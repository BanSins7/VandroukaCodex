"use client";

import { ReactNode, useCallback, useEffect, useState, useRef, type MouseEvent } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import {
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Bell,
  MoreVertical,
  MoreHorizontal,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useCmsSiteContent } from "@/contexts/CmsSiteContentContext";
import { cmsLinksForZone, isExternalCmsHref } from "@/lib/cmsSiteContent";
import { motion, AnimatePresence } from "motion/react";
import { Avatar, Badge } from "./ui";
import { NotificationCenter } from "./NotificationCenter";
import { UserProfile } from "./UserProfile";
import { CommandPaletteNext } from "./CommandPaletteNext";
import { NAV_ITEMS, MOBILE_NAV, PRIMARY_NAV, ROUTE_TO_PATH } from "@/lib/navigation";
import { DEFAULT_LOCALE, getLocaleFromPath, stripLocaleFromPath, withLocale } from "@/i18n/locales";
import { useAuthStore } from "@/store/authStore";
import { useProfileStore } from "@/store/profileStore";
import { getAccessToken } from "@/lib/apiClient";
import { useSubscriptionStore } from "@/store/subscriptionStore";
import { useTripsStore } from "@/store/tripsStore";
import { subscriptionTierName } from "@/lib/subscriptionI18n";
import { cn } from "@/lib/utils";
import { useHotkey } from "@/hooks/useHotkey";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useAccessibleOverlay } from "@/hooks/useAccessibleOverlay";
import styles from "@/app/(app)/AppShell.module.scss";

export function AppShellNext({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const { settings, links: cmsLinks } = useCmsSiteContent();
  const router = useRouter();
  const pathname = usePathname();
  const normalizedPathname = stripLocaleFromPath(pathname);
  const locale = getLocaleFromPath(pathname) ?? DEFAULT_LOCALE;
  const hrefFor = useCallback((path: string) => withLocale(path, locale), [locale]);
  const isActivePath = useCallback((href: string, exact = false) => {
    return exact
      ? normalizedPathname === href
      : normalizedPathname === href || normalizedPathname.startsWith(href + "/");
  }, [normalizedPathname]);
  // Match the SCSS sidebar cutoff (1024px inclusive).
  const compactNav = useMediaQuery("(max-width: 1024px)");
  const { user } = useAuthStore();
  const { isGuest } = useAuthStore();
  const profileAvatar = useProfileStore((s) => s.profile.avatar);
  const userAvatar = user?.avatar || profileAvatar || undefined;
  const { tier, subscription, loadSubscription, reset: resetSubscription } = useSubscriptionStore();
  const activeTripId = useTripsStore((s) => s.activeTrip);
  const activeTrip = useTripsStore((s) => s.trips.find((tr) => tr.id === s.activeTrip) ?? null);
  const navPathFor = useCallback(
    (routeId: keyof typeof ROUTE_TO_PATH) => {
      if (activeTripId) {
        if (routeId === "chat") return `/dashboard/trip/${activeTripId}`;
        if (routeId === "map") return `/dashboard/trip/${activeTripId}/route`;
        if (routeId === "estimates") return `/dashboard/trip/${activeTripId}/budget`;
      }
      return ROUTE_TO_PATH[routeId];
    },
    [activeTripId]
  );
  const trialEndDate = subscription?.trialEndDate ?? null;
  const trialDaysLeft =
    trialEndDate && tier === "PAID"
      ? Math.max(0, Math.ceil((new Date(trialEndDate).getTime() - Date.now()) / 86400000))
      : null;

  const [collapsed, setCollapsed] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem("vandrouka.sidebar.collapsed") === "1";
  });

  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [reminderUnreadCount, setReminderUnreadCount] = useState(0);
  const [profileOpen, setProfileOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreDrawerRef = useRef<HTMLDivElement>(null);
  useAccessibleOverlay({
    open: compactNav && moreOpen,
    containerRef: moreDrawerRef,
    onClose: () => setMoreOpen(false),
  });
  useEffect(() => {
    if (!compactNav) setMoreOpen(false);
  }, [compactNav]);
  const [isNavigating, setIsNavigating] = useState(false);

  useEffect(() => {
    setIsNavigating(false);
    setMoreOpen(false);
  }, [pathname]);
  useEffect(() => {
    if (!user || isGuest) {
      resetSubscription();
      return;
    }
    void loadSubscription().catch(() => undefined);
  }, [isGuest, loadSubscription, resetSubscription, user?.id]);

  useEffect(() => {
    if (!user || isGuest) setReminderUnreadCount(0);
  }, [isGuest, user]);

  const unreadCount = reminderUnreadCount;


  useEffect(() => {
    const paths = Array.from(new Set(NAV_ITEMS.map((item) => navPathFor(item.id))));
    const timer = window.setTimeout(() => {
      paths.forEach((path) => router.prefetch(hrefFor(path)));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [hrefFor, navPathFor, router]);

  const handleShellClick = useCallback((event: MouseEvent<HTMLDivElement>) => {
    const anchor = (event.target as HTMLElement).closest("a[href]");
    if (!anchor) return;
    const href = anchor.getAttribute("href");
    if (!href || href.startsWith("#")) return;
    const url = new URL(href, window.location.origin);
    if (url.origin !== window.location.origin) return;
    const targetPath = stripLocaleFromPath(url.pathname);
    if (targetPath.startsWith("/dashboard") && targetPath !== normalizedPathname) {
      setIsNavigating(true);
    }
  }, [normalizedPathname]);

  useEffect(() => {
    const INPUT_TAGS = ["INPUT", "TEXTAREA", "SELECT"];
    let focusOutTimer: ReturnType<typeof setTimeout> | null = null;
    const onFocusIn = (e: FocusEvent) => {
      if (INPUT_TAGS.includes((e.target as HTMLElement)?.tagName)) {
        setKeyboardOpen(true);
      }
    };
    const onFocusOut = () => {
      if (focusOutTimer) clearTimeout(focusOutTimer);
      focusOutTimer = setTimeout(() => {
        const active = document.activeElement;
        if (!active || !INPUT_TAGS.includes(active.tagName)) {
          setKeyboardOpen(false);
        }
      }, 100);
    };
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      if (focusOutTimer) clearTimeout(focusOutTimer);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
    };
  }, []);

  // Track virtual keyboard height via VisualViewport API so mobile tabbar
  // stays above the keyboard instead of disappearing behind it.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      const kh = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      document.documentElement.style.setProperty("--keyboard-h", `${kh}px`);
    };
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    update();
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
      document.documentElement.style.removeProperty("--keyboard-h");
    };
  }, []);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((c) => {
      const next = !c;
      try {
        localStorage.setItem("vandrouka.sidebar.collapsed", next ? "1" : "0");
      } catch { /* ignore */ }
      return next;
    });
  }, []);

  useHotkey("mod+k", () => setCommandOpen(true));
  useHotkey("mod+b", () => toggleCollapsed());

  const hideFooter =
    normalizedPathname.includes("/map") ||
    normalizedPathname.includes("/chat") ||
    normalizedPathname.startsWith("/dashboard/trip");

  const isTripWorkspace =
    normalizedPathname.startsWith("/dashboard/trip") ||
    pathname.includes("/dashboard/trip");

  if (isTripWorkspace) {
    return (
      <div className={styles.shellTrip} onClickCapture={handleShellClick}>
        <main className={styles.contentTrip} id="main-content">
          {children}
        </main>

        <CommandPaletteNext isOpen={commandOpen} onClose={() => setCommandOpen(false)} />
        <NotificationCenter
          isOpen={notificationsOpen}
          onClose={() => setNotificationsOpen(false)}
          onUnreadCountChange={setReminderUnreadCount}
        />
        <UserProfile isOpen={profileOpen} onClose={() => setProfileOpen(false)} />
      </div>
    );
  }

  return (
    <div
      className={cn(styles.shell, collapsed && styles.collapsed, keyboardOpen && compactNav && styles.keyboardOpen)}
      onClickCapture={handleShellClick}
    >
      {/* Sidebar */}
      <aside className={styles.sidebar} aria-label={t("nav.mainNavigation")}>
        <div className={styles.sidebarHeader}>
          <Link href={hrefFor("/dashboard/trips")} className={styles.brand} aria-label={`${settings.siteName}: ${t("nav.homeAria")}`}>
            <img src={settings.logoUrl} alt={settings.siteName} className={styles.brandLogo} />
          </Link>
        </div>

        <nav className={styles.sidebarBody}>
          <div className={styles.navSection}>{t("nav.navigation")}</div>
          {PRIMARY_NAV.map((item) => {
            const Icon = item.icon;
            const href = navPathFor(item.id);
            const active = isActivePath(href);
            return (
              <Link
                key={item.id}
                href={hrefFor(href)}
                className={cn(styles.navItem, active && styles.active)}
                aria-current={active ? "page" : undefined}
                title={collapsed ? t(item.label) : undefined}
                data-tour-id={`sidebar-${item.id}`}
              >
                {active && (
                  <motion.span
                    layoutId="sidebar-nav-active"
                    className={styles.navActiveIndicator}
                    transition={{ type: "spring", stiffness: 360, damping: 30 }}
                  />
                )}
                <Icon />
                <span className={styles.navLabel}>{t(item.label)}</span>
              </Link>
            );
          })}

          <div className={cn(styles.navSection, styles.navSectionMt)}>
            {t("nav.other")}
          </div>
          {NAV_ITEMS.filter((n) => !n.primary).map((item) => {
            const Icon = item.icon;
            const href = navPathFor(item.id);
            const active = isActivePath(href);
            return (
              <Link
                key={item.id}
                href={hrefFor(href)}
                className={cn(styles.navItem, active && styles.active)}
                title={collapsed ? t(item.label) : undefined}
              >
                {active && (
                  <motion.span
                    layoutId="sidebar-nav-active"
                    className={styles.navActiveIndicator}
                    transition={{ type: "spring", stiffness: 360, damping: 30 }}
                  />
                )}
                <Icon />
                <span className={styles.navLabel}>{t(item.label)}</span>
              </Link>
            );
          })}
        </nav>

        <div className={styles.sidebarFooter}>
          <div className={styles.footerBlock}>
            <div className={styles.footerBlockRow}>
              <span className={styles.planName}>
                {t("home.yourPlan")} {subscriptionTierName(t, tier)}
              </span>
              <Badge tone={tier === "FREE" ? "neutral" : "brand"} size="sm">
                {tier === "FREE" ? t("subscription.freePrice") : t("subscription.active")}
              </Badge>
            </div>
            {tier === "FREE" && (
              <Link href={hrefFor("/dashboard/settings")} className={styles.upgradeLink}>
                {t("home.expandPlan")} →
              </Link>
            )}
            {trialDaysLeft !== null && trialDaysLeft > 0 && (
              <div className={styles.trialBadge}>
                {t("subscription.trialDaysLeft", { count: trialDaysLeft })}
              </div>
            )}
          </div>

          <button
            type="button"
            className={styles.userChip}
            onClick={() => setProfileOpen(true)}
            aria-label={t("auth.profile")}
          >
            <Avatar src={userAvatar} name={user?.name} size="sm" />
            <div className={styles.userInfo}>
              <span className={styles.userName}>{user?.name ?? t("common.guest")}</span>
              <span className={styles.userMeta}>{user?.email ?? "—"}</span>
            </div>
            <MoreVertical className={styles.userChevron} size={14} />
          </button>

          <button
            type="button"
            className={cn(styles.navItem, { [styles.hasDot]: unreadCount > 0 })}
            onClick={() => setNotificationsOpen(true)}
            title={t("notifications.title")}
          >
            <Bell />
            <span className={styles.navLabel}>{t("notifications.title")}</span>
            {unreadCount > 0 && <Badge tone="brand" size="sm">{unreadCount}</Badge>}
          </button>

          <button
            type="button"
            className={styles.navItem}
            onClick={toggleCollapsed}
            title={t("nav.collapseSidebar")}
          >
            {collapsed ? <ChevronsRight /> : <ChevronsLeft />}
            <span className={styles.navLabel}>{t("nav.collapse")}</span>
          </button>
        </div>
      </aside>

      {/* Main area */}
      <div className={styles.main}>
        <main className={styles.content} id="main-content">
          {isNavigating && <div className={styles.routeProgress} aria-hidden="true" />}
          {user && !isGuest && user.isVerified === false && (
            <div className={styles.verifyBanner} role="alert">
              <span>{t("appShell.verifyBannerText", { email: user.email })}</span>
              <button
                type="button"
                className={styles.verifyBannerBtn}
                onClick={async () => {
                  try {
                    const token = getAccessToken();
                    await fetch("/api/auth/verification-code", {
                      method: "POST",
                      headers: token ? { Authorization: `Bearer ${token}` } : {},
                    });
                  } catch { /* ignore */ }
                }}
              >
                {t("appShell.sendVerificationAgain")}
              </button>
            </div>
          )}
          {children}
          {/* Скрываем футер на страницах карты и чата */}
          {!hideFooter && (
            <footer className={styles.appFooter}>
              <span>© {new Date().getFullYear()} {settings.footerCopyright}</span>
              <div className={styles.appFooterLinks}>
                {(cmsLinksForZone(cmsLinks, "app-footer").length
                  ? cmsLinksForZone(cmsLinks, "app-footer")
                  : [
                      { id: "about", href: "/about", label: t("appShell.footerAbout"), external: false },
                      { id: "privacy", href: "/privacy", label: t("appShell.footerPrivacy"), external: false },
                      { id: "terms", href: "/terms", label: t("appShell.footerTerms"), external: false },
                      { id: "payment", href: "/payment-info", label: t("paymentInfo.footerLink"), external: false },
                      { id: "contacts", href: "/contacts", label: t("appShell.footerContacts"), external: false },
                    ]
                ).map((item) => {
                  const external = item.external || isExternalCmsHref(item.href);
                  return (
                    <a
                      key={item.id}
                      href={external ? item.href : hrefFor(item.href)}
                      target={external ? "_blank" : undefined}
                      rel={external ? "noopener noreferrer" : undefined}
                    >
                      {item.label}
                    </a>
                  );
                })}
                {settings.developerUrl && settings.developerName ? (
                  <a href={settings.developerUrl} target="_blank" rel="noopener noreferrer">
                    {settings.developerName}
                  </a>
                ) : null}
              </div>
            </footer>
          )}
        </main>

        {/* Mobile tabbar */}
        {compactNav && !keyboardOpen && (
          <nav className={styles.mobileTabbar} aria-label={t("appShell.mobileNav")}>
            {MOBILE_NAV.slice(0, 2).map((item) => {
              const Icon = item.icon;
              const href = navPathFor(item.id);
              const active = isActivePath(href);
              return (
                <Link
                  key={item.id}
                  href={hrefFor(href)}
                  className={cn(styles.tabBtn, active && styles.active)}
                  aria-label={t(item.label)}
                >
                  <Icon />
                </Link>
              );
            })}

            <div className={styles.tabFabWrap}>
              <button
                type="button"
                className={styles.tabFab}
                aria-label={t("home.createRoute")}
                onClick={async () => {
                  const { createTrip, setActiveTrip } = useTripsStore.getState();
                  const id = await createTrip(t("aiFallback.newTrip"));
                  setActiveTrip(id);
                  // Небольшая задержка чтобы store успел обновиться до рендера ChatScreen
                  await new Promise((r) => setTimeout(r, 50));
                  router.push(hrefFor("/dashboard/trips"));
                }}
              >
                <span className={styles.tabFabIcon}>+</span>
              </button>
            </div>

            {MOBILE_NAV.slice(2, 4).map((item) => {
              const Icon = item.icon;
              const href = navPathFor(item.id);
              const active = isActivePath(href);
              return (
                <Link
                  key={item.id}
                  href={hrefFor(href)}
                  className={cn(styles.tabBtn, active && styles.active)}
                  aria-label={t(item.label)}
                >
                  <Icon />
                </Link>
              );
            })}

            <button
              type="button"
              className={cn(styles.tabBtn, moreOpen && styles.active)}
              onClick={() => setMoreOpen((v) => !v)}
              aria-label={t("nav.more")}
              aria-expanded={moreOpen}
              aria-controls="dashboard-more-drawer"
              aria-haspopup="dialog"
            >
              <MoreHorizontal />
            </button>
          </nav>
        )}

        {/* More drawer */}
        <AnimatePresence>
          {compactNav && moreOpen && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className={styles.moreOverlay}
                onClick={() => setMoreOpen(false)}
              />
              <motion.div
                ref={moreDrawerRef}
                id="dashboard-more-drawer"
                role="dialog"
                aria-modal="true"
                aria-label={t("nav.more")}
                tabIndex={-1}
                initial={{ y: "100%" }}
                animate={{ y: 0 }}
                exit={{ y: "100%" }}
                transition={{ type: "spring", damping: 28, stiffness: 300 }}
                className={styles.moreDrawer}
                drag="y"
                dragConstraints={{ top: 0 }}
                dragElastic={{ top: 0, bottom: 0.35 }}
                onDragEnd={(_, info) => {
                  if (info.offset.y > 80) setMoreOpen(false);
                }}
              >
                <div className={styles.moreHandle} />
                <div className={styles.moreHeader}>
                  <span>{t("nav.more")}</span>
                  <button type="button" className={styles.moreClose} onClick={() => setMoreOpen(false)} aria-label={t("common.close")}><X size={18} /></button>
                </div>

                {/* Профиль/вход — доступен с мобильного через шапку drawer'а.
                    Гостю даёт кнопки «Войти»/«Создать аккаунт», авторизованному — профиль. */}
                <button
                  type="button"
                  className={cn(styles.moreListItem, styles.moreProfile)}
                  onClick={() => { setMoreOpen(false); setProfileOpen(true); }}
                >
                  <span className={styles.moreListIcon}>
                    <Avatar src={userAvatar} name={user?.name ?? undefined} size="sm" />
                  </span>
                  <div className={styles.moreProfileBody}>
                    <span className={styles.moreProfileName}>
                      {user?.name ?? t("common.guest")}
                    </span>
                    <span className={styles.moreProfileHint}>
                      {isGuest
                        ? t("auth.guestTitle")
                        : (user?.email ?? "—")}
                    </span>
                  </div>
                  {isGuest && (
                    <Badge tone="brand" size="sm">
                      {t("auth.login")}
                    </Badge>
                  )}
                </button>

                <div className={styles.moreList}>
                  {NAV_ITEMS.filter(
                    (n) => !MOBILE_NAV.slice(0, 4).find((m) => m.id === n.id)
                  ).map((item) => {
                    const Icon = item.icon;
                    const href = navPathFor(item.id);
                    const active = isActivePath(href);
                    return (
                      <Link
                        key={item.id}
                        href={hrefFor(href)}
                        className={cn(styles.moreListItem, active && styles.active)}
                        onClick={() => setMoreOpen(false)}
                      >
                        <span className={cn(styles.moreListIcon, active && styles.active)}>
                          <Icon size={18} />
                        </span>
                        <span className={styles.moreListLabel}>{t(item.label)}</span>
                        <ChevronRight size={14} className={styles.moreListArrow} />
                      </Link>
                    );
                  })}
                </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>
      </div>

      {/* Overlays */}
      <CommandPaletteNext
        isOpen={commandOpen}
        onClose={() => setCommandOpen(false)}
      />

      <NotificationCenter
        isOpen={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        onUnreadCountChange={setReminderUnreadCount}
      />

      <UserProfile
        isOpen={profileOpen}
        onClose={() => setProfileOpen(false)}
      />
    </div>
  );
}
