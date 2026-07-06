"use client";

import { useState, type ReactNode } from "react";
import { motion } from "motion/react";
import {
  ArrowRight,
  BedDouble,
  Calendar,
  Castle,
  Check,
  Clock,
  ExternalLink,
  Globe,
  MapPin,
  Sparkles,
  Train,
  Utensils,
  Wallet,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ChatAttachment } from "@/store/tripsStore";
import { showToast } from "@/lib/toast";
import { encodeRouteStopsPayload, routeStopsFromAttachment } from "@/lib/alesyaRouteReply";
import { cn } from "@/lib/utils";
import { Badge, Button, SafeImage } from "@/components/ui";
import styles from "./AlesyaMessageCards.module.scss";

const cardMotion = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.22, ease: [0.22, 1, 0.36, 1] as const },
};

const tap = { whileTap: { scale: 0.97 } };

interface AlesyaMessageCardsProps {
  attachments: ChatAttachment[];
  className?: string;
  /** Quick-pick tiles → follow-up prompt to Alesya */
  onPrompt?: (prompt: string) => void;
  /** Widget button actions (vote, apply, book…) */
  onAction?: (label: string) => void;
}

function WidgetLabel({ label, icon }: { label: string; icon?: ReactNode }) {
  return (
    <div className={styles.widgetLabel}>
      {icon ?? <Sparkles size={12} aria-hidden />}
      <span>{label}</span>
    </div>
  );
}

function CardImage({ src, className, icon }: { src: string; className?: string; icon?: React.ReactNode }) {
  return (
    <SafeImage
      src={src}
      className={className}
      fallbackClassName={cn(styles.mediaFallback, className)}
      fallback={icon ?? <Castle size={22} aria-hidden />}
    />
  );
}

function ExcursionCard({
  attachment,
  onAction,
}: {
  attachment: Extract<ChatAttachment, { type: "excursion" }>;
  onAction: (label: string) => void;
}) {
  const { t } = useTranslation();
  const actionLabel = t("tripWorkspace.cards.addToRoute", "В маршрут");

  return (
    <article className={styles.productCard}>
      <div className={styles.productMedia}>
        <CardImage src={attachment.image} className={styles.productImg} />
        <span className={styles.durationPill}>
          <Clock size={12} aria-hidden />
          {attachment.duration}
        </span>
      </div>
      <div className={styles.productBody}>
        <h4 className={styles.productTitle}>{attachment.title}</h4>
        <p className={styles.productDesc}>{attachment.description}</p>
        <div className={styles.productFooter}>
          <span className={styles.productPrice}>{attachment.price}</span>
          <Button variant="primary" size="sm" onClick={() => onAction(actionLabel)}>
            {actionLabel}
          </Button>
        </div>
      </div>
    </article>
  );
}

function HotelVoteCard({
  attachment,
  onAction,
}: {
  attachment: Extract<ChatAttachment, { type: "hotel-vote" }>;
  onAction: (label: string) => void;
}) {
  const { t } = useTranslation();
  const [votedId, setVotedId] = useState<string | null>(null);
  const voteLabel = t("tripWorkspace.cards.vote", "Голос");

  return (
    <motion.article className={cn(styles.widget, styles.hotelWidget)} {...cardMotion}>
      <WidgetLabel
        label={t("tripWorkspace.cards.hotelVote", "Выбор отеля")}
        icon={<BedDouble size={12} aria-hidden />}
      />
      <div className={styles.hotelGridWrap}>
        <div className={styles.hotelGrid}>
      {attachment.hotels.map((hotel, index) => {
        const isVoted = votedId === hotel.id;
        const isFeatured = Boolean(hotel.badge) || index === 0;
        const rating = hotel.rating ?? hotel.stars;
        const nights = hotel.nights ?? 4;
        const source = hotel.source ?? hotel.badge;

        return (
          <motion.button
            key={hotel.id}
            type="button"
            className={cn(styles.hotelCard, isVoted && styles.selected)}
            onClick={() => {
              if (hotel.url) {
                window.open(hotel.url, "_blank", "noopener,noreferrer");
              }
              setVotedId(hotel.id);
              onAction(`${voteLabel}: ${hotel.name}`);
            }}
            {...tap}
          >
            <div className={styles.hotelCardTop}>
              <BedDouble
                size={20}
                aria-hidden
                className={cn(styles.hotelIcon, isFeatured && styles.hotelIconFeatured)}
              />
              {hotel.badge ? (
                <span className={styles.hotelBadge}>{hotel.badge}</span>
              ) : (
                <span className={styles.hotelBadgeSpacer} aria-hidden />
              )}
            </div>
            <h4 className={styles.hotelName}>{hotel.name}</h4>
            {hotel.location && (
              <p className={styles.hotelMeta}>
                {hotel.location}{rating > 0 ? ` • ${rating}★` : ""}
              </p>
            )}
            {source && <p className={styles.hotelMeta}>{source}</p>}
            <div className={styles.hotelFooter}>
              <div className={styles.hotelPriceBlock}>
                <span className={styles.hotelPriceLabel}>
                  {t("tripWorkspace.cards.totalNights", "Итого ({{count}} ночи)", { count: nights })}
                </span>
                <span className={styles.hotelPrice}>{hotel.price}</span>
              </div>
              <span className={cn(styles.voteLink, isVoted && styles.voted)}>
                {isVoted ? (
                  <>
                    <Check size={14} aria-hidden />
                    {t("tripWorkspace.cards.inRoute", "В маршруте")}
                  </>
                ) : (
                  voteLabel
                )}
              </span>
            </div>
          </motion.button>
        );
      })}
        </div>
      </div>
    </motion.article>
  );
}

function SourcesCard({
  attachment,
}: {
  attachment: Extract<ChatAttachment, { type: "sources" }>;
}) {
  const { t } = useTranslation();
  if (!attachment.sources?.length) return null;

  return (
    <motion.article className={cn(styles.widget, styles.sourcesCard)} {...cardMotion}>
      <WidgetLabel
        label={t("groupChatExtra.alesyaSources", "Источники")}
        icon={<Globe size={12} aria-hidden />}
      />
      <ul className={styles.sourcesList}>
        {attachment.sources.map((source, idx) => {
          const inner = (
            <>
              <span className={styles.sourcesDot} aria-hidden />
              <span className={styles.sourcesTitle}>{source.title}</span>
              {source.url ? <ExternalLink size={12} aria-hidden /> : null}
            </>
          );
          return (
            <li key={`${source.title}-${idx}`} className={styles.sourcesItem}>
              {source.url ? (
                <a
                  className={styles.sourcesLink}
                  href={source.url}
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  {inner}
                </a>
              ) : (
                <span className={styles.sourcesLink}>{inner}</span>
              )}
            </li>
          );
        })}
      </ul>
    </motion.article>
  );
}

function RestaurantPickCard({
  attachment,
  onAction,
}: {
  attachment: Extract<ChatAttachment, { type: "restaurant-pick" }>;
  onAction: (label: string) => void;
}) {
  const { t } = useTranslation();
  const [pickedId, setPickedId] = useState<string | null>(null);
  const pickLabel = t("tripWorkspace.cards.pick", "Выбрать");

  return (
    <article className={styles.widget}>
      <WidgetLabel label={t("tripWorkspace.cards.restaurants", "Рестораны")} icon={<Utensils size={12} />} />
      <div className={styles.voteList}>
        {attachment.restaurants.map((r) => {
          const isPicked = pickedId === r.id;
          return (
            <button
              key={r.id}
              type="button"
              className={cn(styles.voteOption, styles.voteWithImage, isPicked && styles.selected)}
              onClick={() => {
                if (r.url) {
                  window.open(r.url, "_blank", "noopener,noreferrer");
                }
                setPickedId(r.id);
                onAction(`${pickLabel}: ${r.name}`);
              }}
            >
              <CardImage src={r.image} className={styles.voteThumb} icon={<Utensils size={18} />} />
              <div className={styles.voteMain}>
                <div className={styles.voteHead}>
                  <h4>{r.name}</h4>
                  {r.tag && <Badge tone="info" size="sm">{r.tag}</Badge>}
                </div>
                <p className={styles.voteMeta}>
                  <span>{r.cuisine}</span>
                  {r.source && (
                    <>
                      <span className={styles.voteMetaSep} aria-hidden>·</span>
                      <span>{r.source}</span>
                    </>
                  )}
                  <span className={styles.voteMetaSep} aria-hidden>·</span>
                  <span>{r.price}</span>
                  {r.rating > 0 && (
                    <>
                      <span className={styles.voteMetaSep} aria-hidden>·</span>
                      <span className={styles.voteMetaRating}>★ {r.rating}</span>
                    </>
                  )}
                </p>
              </div>
              <span className={cn(styles.voteChip, isPicked && styles.done)}>
                {isPicked ? <><Check size={13} />{t("tripWorkspace.cards.picked", "Выбрано")}</> : pickLabel}
              </span>
            </button>
          );
        })}
      </div>
    </article>
  );
}

function ActivityGridCard({
  attachment,
  onAction,
}: {
  attachment: Extract<ChatAttachment, { type: "activity-grid" }>;
  onAction: (label: string) => void;
}) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const addLabel = t("tripWorkspace.cards.addToRoute", "В маршрут");

  return (
    <article className={styles.widget}>
      <WidgetLabel label={attachment.title ?? t("tripWorkspace.cards.activities", "Активности")} />
      <div className={styles.activityGrid}>
        {attachment.items.map((item) => {
          const isOn = selected.has(item.id);
          return (
            <button
              key={item.id}
              type="button"
              className={cn(styles.activityCard, isOn && styles.on)}
              onClick={() => {
                if (item.url) {
                  window.open(item.url, "_blank", "noopener,noreferrer");
                }
                setSelected((prev) => {
                  const next = new Set(prev);
                  if (next.has(item.id)) next.delete(item.id);
                  else next.add(item.id);
                  return next;
                });
                onAction(`${addLabel}: ${item.title}`);
              }}
            >
              <CardImage src={item.image} className={styles.activityImg} />
              <div className={styles.activityBody}>
                {item.tag && <span className={styles.activityTag}>{item.tag}</span>}
                <h4>{item.title}</h4>
                <p>{item.duration} · {item.price}</p>
                {item.source && <p>{item.source}</p>}
              </div>
            </button>
          );
        })}
      </div>
    </article>
  );
}

function BudgetSplitCard({
  attachment,
  onAction,
}: {
  attachment: Extract<ChatAttachment, { type: "budget-split" }>;
  onAction: (label: string) => void;
}) {
  const { t } = useTranslation();
  const [activeId, setActiveId] = useState<string | null>(null);

  return (
    <article className={styles.widget}>
      <WidgetLabel label={t("tripWorkspace.cards.budget", "Бюджет")} icon={<Wallet size={12} />} />
      <div className={styles.widgetBody}>
        <div className={styles.budgetTotal}>
          <span>{t("tripWorkspace.cards.total", "Итого")}</span>
          <strong>{attachment.total}</strong>
        </div>
        <ul className={styles.budgetList}>
          {attachment.lines.map((line) => (
            <li key={line.id}>
              <button
                type="button"
                className={cn(styles.budgetRow, activeId === line.id && styles.on)}
                onClick={() => setActiveId(line.id)}
              >
                <span>{line.label}</span>
                <span className={styles.budgetAmount}>{line.amount}</span>
                <span className={styles.budgetShare}>{line.share}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className={styles.budgetFooter}>
          <span className={styles.voteMeta}>{attachment.perPerson}</span>
          <Button
            variant="primary"
            size="sm"
            onClick={() =>
              onAction(`${t("tripWorkspace.cards.applyBudget", "Применить бюджет")}:${attachment.total}`)
            }
          >
            {t("tripWorkspace.cards.applyBudget", "Применить")}
          </Button>
        </div>
      </div>
    </article>
  );
}

function TransportCard({
  attachment,
  onAction,
}: {
  attachment: Extract<ChatAttachment, { type: "transport" }>;
  onAction: (label: string) => void;
}) {
  const { t } = useTranslation();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const bookLabel = t("tripWorkspace.cards.book", "Выбрать");

  return (
    <article className={styles.widget}>
      <WidgetLabel label={t("tripWorkspace.cards.transport", "Транспорт")} icon={<Train size={12} />} />
      <div className={styles.voteList}>
        {attachment.options.map((opt) => {
          const isOn = selectedId === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              className={cn(styles.voteOption, styles.voteWithImage, isOn && styles.selected)}
              onClick={() => {
                if (opt.url) {
                  window.open(opt.url, "_blank", "noopener,noreferrer");
                }
                setSelectedId(opt.id);
                onAction(`${bookLabel}: ${opt.mode}`);
              }}
            >
              <CardImage src={opt.image} className={styles.voteThumb} icon={<Train size={18} />} />
              <div className={styles.voteMain}>
                <h4>{opt.mode}</h4>
                <p className={styles.voteMeta}>{opt.from} → {opt.to}</p>
                <p className={styles.voteMeta}>{opt.duration}</p>
                <p className={styles.votePrice}>{opt.price}</p>
                {opt.source && <p className={styles.voteMeta}>{opt.source}</p>}
              </div>
              <span className={cn(styles.voteChip, isOn && styles.done)}>
                {isOn ? <><Check size={13} />{bookLabel}</> : bookLabel}
              </span>
            </button>
          );
        })}
      </div>
    </article>
  );
}

function PlaceSpotlightCard({
  attachment,
  onAction,
}: {
  attachment: Extract<ChatAttachment, { type: "place-spotlight" }>;
  onAction: (label: string) => void;
}) {
  const { t } = useTranslation();

  return (
    <article className={styles.widget}>
      <WidgetLabel label={t("tripWorkspace.cards.place", "Место")} icon={<MapPin size={12} />} />
      <div className={styles.hero}>
        <CardImage src={attachment.image} className={styles.heroImg} />
        <div className={styles.heroOverlay}>
          <Badge tone="brand" size="sm">★ {attachment.rating}</Badge>
          <h4>{attachment.title}</h4>
          <p>{attachment.subtitle}</p>
        </div>
      </div>
      <div className={styles.widgetBody}>
        <ul className={styles.tipsList}>
          {attachment.tips.map((tip, i) => (
            <li key={i}>{tip}</li>
          ))}
        </ul>
        <Button variant="primary" size="sm" block rightIcon={<ArrowRight size={14} />} onClick={() => onAction(attachment.cta)}>
          {attachment.cta}
        </Button>
      </div>
    </article>
  );
}

function QuickPicksCard({
  attachment,
  onPrompt,
}: {
  attachment: Extract<ChatAttachment, { type: "quick-picks" }>;
  onPrompt?: (prompt: string) => void;
}) {
  const { t } = useTranslation();

  return (
    <article className={styles.widget}>
      <WidgetLabel label={t("tripWorkspace.cards.quickPicks", "Быстрый выбор")} />
      <div className={styles.quickGrid}>
        {attachment.items.map((item) => (
          <button
            key={item.id}
            type="button"
            className={styles.quickCard}
            onClick={() => onPrompt?.(item.prompt)}
          >
            <CardImage src={item.image} className={styles.quickImg} />
            <span>{item.label}</span>
          </button>
        ))}
      </div>
    </article>
  );
}

export function AlesyaMessageCards({ attachments, className, onPrompt, onAction }: AlesyaMessageCardsProps) {
  const { t } = useTranslation();

  const handleAction = (label: string) => {
    if (onAction) {
      onAction(label);
      return;
    }
    showToast.success(t("tripWorkspace.chat.mockAction", "{{label}} — скоро", { label }));
  };

  return (
    <div className={cn(styles.cards, className)}>
      {attachments.map((attachment, index) => {
        switch (attachment.type) {
          case "excursion":
            return <ExcursionCard key={index} attachment={attachment} onAction={handleAction} />;
          case "hotel-vote":
            return <HotelVoteCard key={index} attachment={attachment} onAction={handleAction} />;
          case "restaurant-pick":
            return <RestaurantPickCard key={index} attachment={attachment} onAction={handleAction} />;
          case "activity-grid":
            return <ActivityGridCard key={index} attachment={attachment} onAction={handleAction} />;
          case "budget-split":
            return <BudgetSplitCard key={index} attachment={attachment} onAction={handleAction} />;
          case "transport":
            return <TransportCard key={index} attachment={attachment} onAction={handleAction} />;
          case "place-spotlight":
            return <PlaceSpotlightCard key={index} attachment={attachment} onAction={handleAction} />;
          case "quick-picks":
            return <QuickPicksCard key={index} attachment={attachment} onPrompt={onPrompt} />;
          case "booking":
            return (
              <article key={index} className={styles.widget}>
                <WidgetLabel label={t("tripWorkspace.cards.booking", "Бронирование")} />
                {attachment.image && (
                  <div className={styles.hero}>
                    <CardImage src={attachment.image} className={styles.heroImg} />
                  </div>
                )}
                <div className={styles.widgetBody}>
                  <div className={styles.compactHead}>
                    <h4>{attachment.title}</h4>
                    <Badge tone="info" size="sm">{attachment.status}</Badge>
                  </div>
                  <p className={styles.meta}><Calendar size={14} />{attachment.date}</p>
                  <div className={styles.compactFooter}>
                    <span className={styles.price}>{attachment.amount}</span>
                    <Button variant="primary" size="sm" onClick={() => handleAction(t("tripWorkspace.cards.confirm", "Подтвердить"))}>
                      {t("tripWorkspace.cards.confirm", "Подтвердить")}
                    </Button>
                  </div>
                </div>
              </article>
            );
          case "calendar":
            return (
              <article key={index} className={styles.widget}>
                <WidgetLabel label={t("tripWorkspace.cards.calendar", "Календарь")} />
                <ul className={styles.eventList}>
                  {attachment.events.map((event, i) => (
                    <li key={i}>
                      <span className={styles.eventDate}>{event.date}{event.time ? ` · ${event.time}` : ""}</span>
                      <span className={styles.eventTitle}>{event.title}</span>
                    </li>
                  ))}
                </ul>
              </article>
            );
          case "sources":
            return <SourcesCard key={index} attachment={attachment} />;
          case "route-update":
            return (
              <article key={index} className={styles.widget}>
                <WidgetLabel label={t("tripWorkspace.cards.routeUpdate", "Маршрут")} />
                <div className={styles.widgetBody}>
                  <p className={styles.summary}>{attachment.summary}</p>
                  <ol className={styles.routeList}>
                    {attachment.points.map((point, i) => (
                      <li key={i}>
                        <span className={styles.routeIndex}>{i + 1}</span>
                        <span>{point}</span>
                      </li>
                    ))}
                  </ol>
                  <Button variant="primary" size="sm" block rightIcon={<ArrowRight size={14} />} onClick={() => handleAction(`${t("tripWorkspace.cards.applyRoute", "Применить маршрут")}:${encodeRouteStopsPayload(routeStopsFromAttachment(attachment))}`)}>
                    {t("tripWorkspace.cards.applyRoute", "Применить маршрут")}
                  </Button>
                </div>
              </article>
            );
          default:
            return null;
        }
      })}
    </div>
  );
}
