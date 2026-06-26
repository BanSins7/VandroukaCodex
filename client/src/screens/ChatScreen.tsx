"use client";

import {
  KeyboardEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { motion, AnimatePresence } from "motion/react";
import dynamic from "next/dynamic";
import { useTranslation } from "react-i18next";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  ArrowUp,
  Sparkles,
  User as UserIcon,
  MapPin,
  Clock,
  Trash2,
  Download,
  Eye,
  MessageSquare,
  Users,
  Navigation,
  Wallet,
  Calendar,
  Heart,
  Users2,
  Utensils,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { Button } from "../components/ui/Button";
import { IconButton } from "../components/ui/IconButton";
import { EmptyState } from "../components/ui/EmptyState";
import { PDFPreview } from "../components/PDFPreview";
import { GroupChat } from "../components/GroupChat";
import { OnboardingTour, useOnboardingControls } from "../components/OnboardingTour";
import { TripSwitcher } from "../components/TripSwitcher";
import { chatWithAIStream, generateRoute, classifyIntent, generateTripMeta, type TravelRoute, type AIContext } from "@/lib/groq";
import { exportRouteToPDF } from "../lib/pdfExport";
import { useSubscriptionStore } from "../store/subscriptionStore";
import { useRouteStore } from "../store/routeStore";
import { useAuthStore } from "../store/authStore";
import { useTripsStore } from "../store/tripsStore";
import { useActivitiesStore } from "../store/activitiesStore";
import { useAuthGate } from "../hooks/useAuthGate";
import { showToast } from "../lib/toast";
import { cn } from "../lib/utils";
import { ROUTE_COLORS } from "../constants";
import styles from "./ChatScreen.module.scss";

const MapView = dynamic(
  () => import("../components/MapView").then((module) => module.MapView),
  { ssr: false }
);

interface ChatScreenProps {
  onRouteUpdate?: (route: TravelRoute | null) => void;
  currentRoute?: TravelRoute | null;
  onOpenMap?: () => void;
}

// ── Подсказки-чипы над инпутом ───────────────────────────────────────────────
const CHIP_KEYS = [
  { icon: <Wallet size={13} />,    labelKey: "chat.budget",   fillKey: "chat.budgetFill" },
  { icon: <Calendar size={13} />,  labelKey: "chat.days",      fillKey: "chat.daysFill" },
  { icon: <Users2 size={13} />,    labelKey: "chat.company", fillKey: "chat.companyFill" },
  { icon: <Heart size={13} />,     labelKey: "chat.interests", fillKey: "chat.interestsFill" },
  { icon: <Utensils size={13} />,  labelKey: "chat.food",  fillKey: "chat.foodFill" },
  { icon: <MapPin size={13} />,    labelKey: "chat.fromWhere",   fillKey: "chat.fromFill" },
];

export function ChatScreen({
  onRouteUpdate,
  currentRoute,
  onOpenMap,
}: ChatScreenProps) {
  const { t, i18n } = useTranslation();
  const { canUse } = useSubscriptionStore();
  const { selectedActivities } = useRouteStore();
  const { user } = useAuthStore();
  const { trips, activeTrip: activeTripId, addAIMessage, setRoute: setTripRoute, createTrip, setActiveTrip } = useTripsStore();
  const { ensureAuth, gate } = useAuthGate();
  const onboarding = useOnboardingControls();

  const ALESYA_WELCOME = useMemo(() => ({
    id: "welcome",
    role: "assistant" as const,
    content: t(
      "chat.alesyaWelcome",
      "Привет! Я **Алеся** — AI-гид по Беларуси.\n\nРасскажите про путешествие: куда едете, на сколько дней, какой бюджет и что хочется увидеть. Я соберу маршрут с точками, временем и сметой."
    ),
    at: 0,
  }), [t]);

  const activeTrip = trips.find(t => t.id === activeTripId) ?? null;
  const messages = activeTrip?.aiMessages || [];
  const displayMessages = useMemo(() => {
    const withoutWelcome = messages.filter((m) => m.id !== "welcome");
    return [ALESYA_WELCOME, ...withoutWelcome];
  }, [messages, ALESYA_WELCOME]);
  const storedRoute = activeTrip?.route || null;
  // Chat panel shows group chat button only when there are other members beside the current user
  const hasGroupMembers = (activeTrip?.members?.length ?? 0) > 1;

  const [input, setInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [groupChatOpen, setGroupChatOpen] = useState(false);
  const [pdfPreviewOpen, setPdfPreviewOpen] = useState(false);
  const [userCity, setUserCity] = useState<string | null>(null);
  const [geoStatus, setGeoStatus] = useState<"idle" | "loading" | "done" | "denied">("idle");
  const [infoCollapsed, setInfoCollapsed] = useState(false);
  const [focusedPointIdx, setFocusedPointIdx] = useState<number | null>(null);

  const endRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);

  const activeRoute = currentRoute || storedRoute;
  const isFirstRun = messages.filter((m) => m.role === "user").length === 0;

  // ── Onboarding-тур: автостарт при первом заходе ─────────────────────────
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (onboarding.isDone()) return;
    const timer = window.setTimeout(() => onboarding.start(), 400);
    return () => window.clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Геолокация при первом открытии ──────────────────────────────────────
  useEffect(() => {
    if (geoStatus !== "idle" || !isFirstRun) return;
    if (!navigator.geolocation) { setGeoStatus("denied"); return; }

    setGeoStatus("loading");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { latitude, longitude } = pos.coords;
          const params = new URLSearchParams({
            lat: String(latitude),
            lon: String(longitude),
          });
          const res = await fetch(`/api/geocode/reverse?${params.toString()}`);
          if (!res.ok) { setGeoStatus("denied"); return; }
          const data = await res.json();
          const addr = data?.hit?.address ?? {};
          const city =
            addr.city ||
            addr.town ||
            addr.village ||
            addr.county ||
            addr.state ||
            null;
          setUserCity(city);
          setGeoStatus("done");
        } catch {
          setGeoStatus("denied");
        }
      },
      () => setGeoStatus("denied"),
      { timeout: 6000 }
    );
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Sync route → routeStore убран: routePoints и budget теперь живут
  // только в tripsStore (Trip.route). MapView и HomeScreen читают оттуда напрямую.

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, isTyping]);

  useEffect(() => {
    if (!taRef.current) return;
    taRef.current.style.height = "auto";
    taRef.current.style.height = Math.min(taRef.current.scrollHeight, 140) + "px";
  }, [input]);

  // ── Отправка ─────────────────────────────────────────────────────────────
  const handleSend = async (override?: string) => {
    const text = (override ?? input).trim();
    if (!text || isTyping) return;

    // Если нет активной поездки — создаём автоматически
    let trip = activeTrip;
    if (!trip) {
      const newId = await createTrip(t("trips.newTrip"));
      setActiveTrip(newId);
      trip = useTripsStore.getState().trips.find(t => t.id === newId) ?? null;
      if (!trip) return;
    }

    const isFirstUserMessage = messages.filter(m => m.role === "user").length === 0;
    const enrichedText =
      isFirstUserMessage && userCity
        ? `${text}\n\n[Геолокация пользователя: ${userCity}]`
        : text;

    addAIMessage(trip.id, {
      id: `u-${Date.now()}`,
      role: "user",
      content: text,
      at: Date.now(),
    });
    setInput("");
    setIsTyping(true);

    // Контекст для AI — включает активности всех участников группы
    const memberSelections = trip.route?.memberSelections ?? {};
    const allGroupActivityIds = new Set<string>([
      ...selectedActivities,
      ...Object.values(memberSelections).flat(),
    ]);
    const allGroupActivityNames = Array.from(allGroupActivityIds)
      .map(id => useActivitiesStore.getState().findById(id)?.name)
      .filter(Boolean) as string[];

    const aiContext: AIContext = {
      group: (trip.members?.length ?? 0) > 1
        ? {
            memberCount: trip.members.length,
            startDate: trip.startDate,
            endDate: trip.endDate,
            description: trip.description,
          }
        : undefined,
      activities: allGroupActivityNames.length ? allGroupActivityNames : undefined,
      currentRoute: trip.route?.destination,
      routePoints: trip.route?.points?.length
        ? trip.route.points.map((p) => p.name)
        : undefined,
    };

    try {
      const history = messages
        .filter((m) => m.id !== "welcome")
        .map(m => ({ role: m.role, content: m.content }));

      // 1. Классификация через AI (не regex)
      const intent = await classifyIntent(text);
      if (!intent.isTravelRelated) {
        addAIMessage(trip.id, {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: intent.reply || t("chat.travelOnly"),
          at: Date.now(),
        });
        return;
      }

      // 2. Название поездки по первому сообщению
      if (isFirstUserMessage) {
        const tripIdForMeta = trip.id;
        generateTripMeta(text)
          .then(({ name, description }) => {
            useTripsStore.getState().updateTrip(tripIdForMeta, { name, description });
          })
          .catch((err) => console.error("[trips] generateTripMeta failed:", err));
      }

      // 3. Маршрут или обычный ответ — решает AI, не regex
      if (intent.wantsRoute) {
        const route = await generateRoute(enrichedText, history as any, aiContext);
        setTripRoute(trip.id, route);
        onRouteUpdate?.(route);

        // Добавляем сообщение с кнопкой "на карту"
        const routeSummary = renderRouteSummary(route);
        addAIMessage(trip.id, {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: routeSummary,
          at: Date.now(),
        });
      } else {
        // Streaming ответ
        const streamMsgId = `a-${Date.now()}`;
        addAIMessage(trip.id, {
          id: streamMsgId,
          role: "assistant",
          content: "",
          at: Date.now(),
        });

        const streamTripId = trip.id;
        let accumulated = "";
        await chatWithAIStream(
          enrichedText,
          history as any,
          aiContext,
          (chunk) => {
            accumulated += chunk;
            // Обновляем последнее сообщение по мере поступления токенов.
            // Читаем актуальное состояние через getState() чтобы избежать stale closure
            // при быстром переключении trip во время стриминга.
            const state = useTripsStore.getState();
            const currentTrip = state.trips.find((tr) => tr.id === streamTripId);
            if (!currentTrip) return;
            const msgs = currentTrip.aiMessages.map((m) =>
              m.id === streamMsgId ? { ...m, content: accumulated } : m
            );
            useTripsStore.setState({
              trips: state.trips.map((tr) =>
                tr.id === streamTripId ? { ...tr, aiMessages: msgs } : tr
              ),
            });
          }
        );
      }
    } catch (e) {
      console.error(e);
      addAIMessage(trip.id, {
        id: `a-${Date.now()}`,
        role: "assistant",
        content: t("chat.serviceError"),
        at: Date.now(),
      });
    } finally {
      setIsTyping(false);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); }
  };

  const handleReset = () => {
    if (!activeTrip) return;

    // Очищаем маршрут
    setTripRoute(activeTrip.id, null);
    onRouteUpdate?.(null);

    // Очищаем сообщения AI (оставляем только приветствие)
    const { clearAIMessages } = useTripsStore.getState();
    clearAIMessages(activeTrip.id);

    showToast.success(t("chatExtra.chatCleared"));
  };

  const handleExport = () => {
    if (!ensureAuth()) return;
    if (!activeRoute) return showToast.error(t("chatExtra.buildRouteFirst"));
    if (!canUse("canExportPDF")) return showToast.error(t("estimates.pdfFreeOnly"));
    exportRouteToPDF(activeRoute, undefined, i18n.language);
  };

  const handlePreview = () => {
    if (!ensureAuth()) return;
    if (!activeRoute) return showToast.error(t("chatExtra.buildRouteFirst"));
    setPdfPreviewOpen(true);
  };

  // Вставляем префикс чипа в инпут и фокусируем
  const handleChip = (fill: string) => {
    setInput(prev => prev.startsWith(fill) ? prev : fill + prev.replace(/^[^:]+:\s*/, ""));
    setTimeout(() => {
      if (!taRef.current) return;
      taRef.current.focus();
      const len = taRef.current.value.length;
      taRef.current.setSelectionRange(len, len);
    }, 0);
  };

  return (
    <div className={styles.screen}>
      {/* ── Chat column ── */}
      <section className={styles.chat}>
        <header className={styles.chatHeader}>

          <div className={styles.chatHeaderInfo}>
            <h2>{t("chat.chatName", "Алеся")}</h2>
            <p>{t("chat.onlineStatus", "Онлайн · AI-гид по Беларуси")}</p>
          </div>
          <TripSwitcher />
          <div className={styles.chatHeaderActions}>
            {geoStatus === "loading" && (
              <span className={styles.geoChip}>
                <Navigation size={12} className={styles.geoSpin} /> {t("chat.detectingCity", "Определяю…")}
              </span>
            )}
            {geoStatus === "done" && userCity && (
              <span className={cn(styles.geoChip, styles.geoDone)}>
                <MapPin size={12} /> {userCity}
              </span>
            )}
            {hasGroupMembers && (
              <IconButton icon={<Users />} label={t("chat.groupChat", "Групповой чат")} onClick={() => ensureAuth(() => setGroupChatOpen(true))} size="sm" />
            )}
            <IconButton icon={<Trash2 />} label={t("chat.clearChat", "Очистить чат")} onClick={handleReset} size="sm" />
          </div>
        </header>

        {/* Messages */}
        <div className={styles.messages} role="log" aria-live="polite">
          {displayMessages.map((m) => (
            <div key={m.id} className={cn(styles.row, m.role === "user" && styles.user)}>
              <span className={cn(styles.avatar, m.role === "user" && styles.userAvatar)} aria-hidden>
                {m.role === "user" ? <UserIcon /> : <span className={styles.alesyaAvatarSmall}>А</span>}
              </span>
              <div>
                <div className={styles.bubble}>
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown>
                  {/* Кнопка "на карту" если сообщение содержит маршрут */}
                  {m.role === "assistant" && m.content.includes("**Маршрут") && activeRoute && (
                    <button
                      type="button"
                      className={styles.mapButton}
                      onClick={() => onOpenMap?.()}
                    >
                      <MapPin size={14} />
                      На карту
                    </button>
                  )}
                </div>
                <div className={styles.meta}>
                  {new Date(m.at).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}
                </div>
              </div>
            </div>
          ))}

          {isFirstRun && (
            <motion.div
              className={styles.suggestBlock}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.18, duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className={styles.suggestLabel}>{t("chat.tryThese")}</div>
              <div className={styles.suggestGrid}>
                {[
                  { icon: <MapPin size={14}/>, prompt: "Составь маршрут на выходные из Минска в Брест", labelKey: "planner.presetMinskBrest" },
                  { icon: <Sparkles size={14}/>, prompt: "Покажи интересные замки в Гродно и окрестностях", labelKey: "planner.presetCastlesGrodno" },
                  { icon: <Navigation size={14}/>, prompt: "Природные места рядом с Витебском", labelKey: "planner.presetNatureVitebsk" },
                  { icon: <Utensils size={14}/>, prompt: "Гастротур по Минску на один день", labelKey: "planner.presetGastroMinsk" },
                ].map((s, idx) => (
                  <motion.button
                    key={s.labelKey}
                    className={styles.suggestBtn}
                    onClick={() => {
                      setInput(s.prompt);
                      setTimeout(() => {
                        if (!taRef.current) return;
                        taRef.current.focus();
                        const len = taRef.current.value.length;
                        taRef.current.setSelectionRange(len, len);
                      }, 0);
                    }}
                    type="button"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.24 + idx * 0.055, duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
                    whileTap={{ scale: 0.97 }}
                  >
                    {s.icon}<span>{t(s.labelKey)}</span>
                  </motion.button>
                ))}
              </div>
            </motion.div>
          )}

          {isTyping && (
            <div className={styles.row}>
              <span className={styles.avatar} aria-hidden><span className={styles.alesyaAvatarSmall}>А</span></span>
              <div className={styles.typing} aria-label={t("chatExtra.aiTyping", "AI-гид печатает")}>
                <span /><span /><span />
              </div>
            </div>
          )}
          <div ref={endRef} />
        </div>

        {/* ── Composer ── */}
        <div className={styles.composer}>
          {/* Quick chips */}
          <div className={styles.chips} data-tour-id="chat-chips">
            {CHIP_KEYS.map(c => {
              const label = t(c.labelKey);
              const fill = t(c.fillKey);
              return (
                <button
                  key={c.labelKey}
                  type="button"
                  className={cn(styles.chip, input.startsWith(fill) && styles.chipActive)}
                  onClick={() => handleChip(fill)}
                >
                  {c.icon}{label}
                </button>
              );
            })}
          </div>

          <div className={styles.composerBox} data-tour-id="chat-composer">
            <textarea
              ref={taRef}
              className={styles.composerInput}
              placeholder={
                userCity
                  ? t("chat.placeholderWithCity", "Куда из {{city}}? Опишите поездку…", { city: userCity })
                  : t("chat.placeholder", "Опишите поездку: город, дни, интересы…")
              }
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              rows={1}
            />
            <motion.button
              type="button"
              className={styles.sendBtn}
              disabled={!input.trim() || isTyping}
              onClick={() => handleSend()}
              aria-label={t("chat.send", "Отправить")}
              whileTap={input.trim() && !isTyping ? { scale: 0.87, y: 1 } : undefined}
              transition={{ duration: 0.1 }}
            >
              <ArrowUp />
            </motion.button>
          </div>

          <div className={styles.composerHint}>
            <kbd>↵</kbd> {t("chat.hintSend", "отправить")} · <kbd>Shift</kbd>+<kbd>↵</kbd> {t("chat.hintNewline", "новая строка")}
          </div>
        </div>
      </section>

      {/* ── Right panel ── */}
      <aside className={styles.rightPanel}>
        <AnimatePresence mode="wait">
        {!activeRoute ? (
          <motion.div
            key="empty-panel"
            className={styles.emptyPanel}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            <EmptyState
              icon={<MessageSquare size={32} />}
              title="Начните диалог"
              description={t("chat.describeTrip", "Опишите поездку AI-гиду — появится маршрут на карте с точками и бюджетом")}
            />
          </motion.div>
        ) : (
          <motion.div
            key="route-panel"
            initial={{ opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
            style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}
          >
            <section className={styles.mapSection}>
              <div className={styles.mapContainer}><MapView focusedPointIdx={focusedPointIdx} onFocusedPointIdxChange={setFocusedPointIdx} /></div>
            </section>

            <section className={cn(styles.infoSection, infoCollapsed && styles.infoCollapsed)}>
              <div className={styles.routeHeader}>
                <div>
                  <h3>{activeRoute.destination}</h3>
                  {!infoCollapsed && (
                    <div className={styles.routeMeta}>
                      <span><MapPin size={12} /> {activeRoute.points.length} точек</span>
                      <span><Clock size={12} /> {activeRoute.totalDuration}</span>
                    </div>
                  )}
                </div>
                <div className={styles.routeHeaderActions}>
                  {!infoCollapsed && (
                    <>
                      <Button size="sm" variant="outline" leftIcon={<Eye size={14} />} onClick={handlePreview}>
                        Просмотр
                      </Button>
                      <Button size="sm" variant="outline" leftIcon={<Download size={14} />} onClick={handleExport}>
                        PDF
                      </Button>
                    </>
                  )}
                  <button
                    type="button"
                    className={styles.collapseBtn}
                    onClick={() => setInfoCollapsed(v => !v)}
                    title={infoCollapsed ? t("chat.collapsedExpand") : t("chat.collapsedCollapse")}
                    aria-label={infoCollapsed ? t("chat.collapsedExpand") : t("chat.collapsedCollapse")}
                  >
                    {infoCollapsed ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                  </button>
                </div>
              </div>

              {!infoCollapsed && (
                <>
                  <div className={styles.pointsSection}>
                    <h4>{t("chat.routePoints")}</h4>
                    <div className={styles.pointList}>
                    {activeRoute.points.map((p, i) => (
                        <div
                          key={`${p.name}-${i}`}
                          className={cn(styles.pointCard, focusedPointIdx === i && styles.pointCardActive)}
                          role="button"
                          tabIndex={0}
                          onClick={() => setFocusedPointIdx(i)}
                          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") setFocusedPointIdx(i); }}
                        >
                          <span
                            className={styles.pointNumber}
                            style={{ background: ROUTE_COLORS[i % ROUTE_COLORS.length] }}
                          >{i + 1}</span>
                          <div className={styles.pointBody}>
                            <div className={styles.pointRow}>
                              <span className={styles.pointName}>{p.name}</span>
                              <span className={styles.pointMeta}>
                                {p.estimatedTime && <><span className={styles.metaDot}>·</span><span>⏱ {p.estimatedTime}</span></>}
                                {p.estimatedCost ? <><span className={styles.metaDot}>·</span><span>{p.estimatedCost} BYN</span></> : null}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {activeRoute.budget && (
                    <div className={styles.budgetSection}>
                      <h4>{t("chat.tripBudget")}</h4>
                      <div className={styles.budgetGrid}>
                        <div className={styles.budgetItem}><span>{t("chat.transport")}</span><strong>{activeRoute.budget.transport} BYN</strong></div>
                        <div className={styles.budgetItem}><span>{t("chat.accommodation")}</span><strong>{activeRoute.budget.accommodation} BYN</strong></div>
                        <div className={styles.budgetItem}><span>{t("chat.food")}</span><strong>{activeRoute.budget.food} BYN</strong></div>
                        <div className={styles.budgetItem}><span>{t("chat.activities")}</span><strong>{activeRoute.budget.activities} BYN</strong></div>
                        <div className={styles.budgetTotal}><span>{t("chat.total")}</span><strong>{activeRoute.budget.total} BYN</strong></div>
                      </div>
                    </div>
                  )}
                </>
              )}
            </section>
          </motion.div>
        )}
        </AnimatePresence>
      </aside>

      <GroupChat
        groupId={activeTrip?.id ?? "default-group"}
        currentUserId={user?.id || "user-1"}
        isOpen={groupChatOpen}
        onClose={() => setGroupChatOpen(false)}
      />

      <PDFPreview
        isOpen={pdfPreviewOpen}
        onClose={() => setPdfPreviewOpen(false)}
        route={activeRoute}
      />

      <OnboardingTour open={onboarding.open} onClose={onboarding.close} />
      {gate}
    </div>
  );
}

function renderRouteSummary(route: TravelRoute): string {
  const lines: string[] = [];
  lines.push(`**Маршрут «${route.destination}»**`);
  lines.push("");
  lines.push(route.description);
  lines.push("");
  lines.push(`**Длительность:** ${route.totalDuration}`);
  lines.push("");
  lines.push("**Точки:**");
  route.points.forEach((p, i) => lines.push(`${i + 1}. **${p.name}** — ${p.estimatedTime}`));
  if (route.budget) {
    lines.push("");
    lines.push(`**Бюджет:** ~${route.budget.total} BYN`);
  }
  lines.push("");
  lines.push("Справа — карточка маршрута. Можно открыть карту или выгрузить PDF.");
  return lines.join("\n");
}
