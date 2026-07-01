"use client";

import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { Skeleton } from "@/components/ui";
import type { TripWorkspaceSection } from "@/lib/tripAlesyaContext";
import styles from "./TripPageSkeletons.module.scss";

function PageHeaderSkeleton({ actions = 2 }: { actions?: number }) {
  return (
    <header className={styles.pageHeader}>
      <div className={styles.headerText}>
        <Skeleton variant="text" width="180px" height={28} />
        <Skeleton variant="line" width="min(320px, 70%)" />
      </div>
      <div className={styles.headerActions}>
        {Array.from({ length: actions }, (_, i) => (
          <Skeleton key={i} variant="block" width={i === 0 ? 120 : 100} height={36} />
        ))}
      </div>
    </header>
  );
}

export function TripChatSkeleton() {
  const { t } = useTranslation();
  return (
    <div className={styles.chatRoot} role="status" aria-label={t("tripSkeleton.chat")}>
      <header className={styles.chatHeader}>
        <div className={styles.chatHeaderMain}>
          <Skeleton variant="circle" width={36} height={36} />
          <Skeleton variant="circle" width={36} height={36} style={{ marginLeft: -8 }} />
          <div className={styles.chatHeaderInfo}>
            <Skeleton variant="text" width="160px" />
            <Skeleton variant="line" width="120px" />
          </div>
        </div>
        <Skeleton variant="block" width={120} height={36} />
      </header>

      <div className={styles.chatMessages}>
        <div className={styles.msgRow}>
          <Skeleton variant="circle" width={34} height={34} />
          <div className={styles.msgBubble}>
            <Skeleton variant="line" />
            <Skeleton variant="line" width="78%" />
            <Skeleton variant="line" width="52%" />
          </div>
        </div>
        <div className={`${styles.msgRow} ${styles.msgRowRight}`}>
          <Skeleton variant="block" width={200} height={44} style={{ borderRadius: 18 }} />
        </div>
        <div className={styles.msgRow}>
          <Skeleton variant="circle" width={34} height={34} />
          <div className={styles.msgBubble}>
            <Skeleton variant="line" />
            <Skeleton variant="line" width="68%" />
          </div>
        </div>
      </div>

      <div className={styles.chatInput}>
        <Skeleton variant="block" width="100%" height={52} style={{ borderRadius: 18 }} />
      </div>
    </div>
  );
}

export function TripRouteSkeleton() {
  const { t } = useTranslation();
  return (
    <div className={styles.fill} role="status" aria-label={t("tripSkeleton.route")}>
      <header className={styles.routeHeader}>
        <div className={styles.headerText}>
          <Skeleton variant="text" width="140px" height={22} />
          <Skeleton variant="line" width="220px" />
        </div>
        <div className={styles.headerActions}>
          <Skeleton variant="block" width={100} height={36} />
          <Skeleton variant="block" width={36} height={36} />
        </div>
      </header>

      <div className={styles.routeBody}>
        <div className={styles.routeTimeline}>
          {[0, 1, 2].map((i) => (
            <div key={i} className={styles.routeStop}>
              <div className={styles.routeRail}>
                <Skeleton variant="circle" width={9} height={9} />
                {i < 2 && <Skeleton variant="block" width={2} height={48} />}
              </div>
              <div className={styles.routeStopBody}>
                <Skeleton variant="text" width="70%" />
                <Skeleton variant="line" width="45%" />
                <Skeleton variant="block" width="100%" height={72} />
              </div>
            </div>
          ))}
        </div>
        <Skeleton variant="block" className={styles.routeMap} />
      </div>
    </div>
  );
}

export function TripLocationsSkeleton() {
  const { t } = useTranslation();
  return (
    <div className={styles.pageScroll} role="status" aria-label={t("tripSkeleton.locations")}>
      <PageHeaderSkeleton actions={2} />
      <div className={styles.chipRow}>
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} variant="block" width={88} height={32} style={{ borderRadius: 999 }} />
        ))}
      </div>
      <div className={styles.locGrid}>
        {Array.from({ length: 8 }, (_, i) => (
          <article key={i} className={styles.locCard}>
            <Skeleton variant="block" className={styles.locImage} />
            <div className={styles.locBody}>
              <Skeleton variant="text" width="75%" />
              <Skeleton variant="line" width="55%" />
              <Skeleton variant="line" width="40%" />
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

export function TripBudgetSkeleton() {
  const { t } = useTranslation();
  return (
    <div className={styles.pagePad} role="status" aria-label={t("tripSkeleton.budget")}>
      <PageHeaderSkeleton actions={2} />
      <div className={styles.budgetGrid}>
        <div className={`${styles.budgetCard} ${styles.budgetTotal}`}>
          <Skeleton variant="text" width="120px" />
          <Skeleton variant="block" width="160px" height={36} />
          <Skeleton variant="block" width="100%" height={8} />
        </div>
        <div className={`${styles.budgetCard} ${styles.budgetPerPerson}`}>
          <Skeleton variant="text" width="100px" />
          <Skeleton variant="block" width="120px" height={28} />
          <Skeleton variant="line" width="80%" />
        </div>
        <div className={styles.budgetCategories}>
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className={styles.categoryRow}>
              <Skeleton variant="block" width={36} height={36} />
              <div className={styles.categoryMain}>
                <div className={styles.categoryHead}>
                  <Skeleton variant="text" width="100px" />
                  <Skeleton variant="line" width="80px" />
                </div>
                <Skeleton variant="block" width="100%" height={6} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function TripBookingSkeleton() {
  const { t } = useTranslation();
  return (
    <div className={styles.pageScroll} role="status" aria-label={t("tripSkeleton.booking")}>
      <PageHeaderSkeleton actions={1} />
      <div className={styles.searchCard}>
        <div className={styles.chipRow} style={{ marginBottom: 0 }}>
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} variant="block" width={96} height={32} />
          ))}
        </div>
        <div className={styles.searchGrid}>
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} variant="block" width="100%" height={44} />
          ))}
        </div>
        <Skeleton variant="block" width={140} height={40} />
      </div>
      <div className={styles.offerList}>
        {Array.from({ length: 4 }, (_, i) => (
          <article key={i} className={styles.offerCard}>
            <div className={styles.offerMain}>
              <Skeleton variant="text" width="120px" />
              <div className={styles.offerRoute}>
                <Skeleton variant="block" width="100%" height={48} />
                <Skeleton variant="line" width={48} />
                <Skeleton variant="block" width="100%" height={48} />
              </div>
            </div>
            <Skeleton variant="block" width={72} height={32} />
          </article>
        ))}
      </div>
    </div>
  );
}

export function TripCalendarSkeleton() {
  const { t } = useTranslation();
  return (
    <div className={styles.pagePad} role="status" aria-label={t("tripSkeleton.calendar")}>
      <header className={styles.calHeader}>
        <Skeleton variant="text" width="180px" height={26} />
        <div className={styles.calNav}>
          <Skeleton variant="block" width={34} height={34} />
          <Skeleton variant="block" width={34} height={34} />
          <Skeleton variant="block" width={100} height={34} />
        </div>
      </header>
      <div className={styles.weekGrid}>
        {Array.from({ length: 7 }, (_, i) => (
          <div key={i} className={styles.dayColumn}>
            <div className={styles.dayHead}>
              <Skeleton variant="line" width="32px" />
              <Skeleton variant="text" width="24px" />
            </div>
            {i % 2 === 0 && <Skeleton variant="block" width="100%" height={64} />}
            {i % 3 === 0 && <Skeleton variant="block" width="100%" height={48} />}
          </div>
        ))}
      </div>
    </div>
  );
}

export function TripNotesSkeleton() {
  const { t } = useTranslation();
  return (
    <div className={styles.pagePad} role="status" aria-label={t("tripSkeleton.notes")}>
      <PageHeaderSkeleton actions={1} />
      <div className={styles.noteGrid}>
        {Array.from({ length: 6 }, (_, i) => (
          <article key={i} className={styles.noteCard}>
            <Skeleton variant="text" width="70%" />
            <Skeleton variant="line" />
            <Skeleton variant="line" width="85%" />
            <Skeleton variant="line" width="55%" />
            <Skeleton variant="line" width="90px" />
          </article>
        ))}
      </div>
    </div>
  );
}

export function TripGroupSkeleton() {
  const { t } = useTranslation();
  return (
    <div className={styles.pageScroll} role="status" aria-label={t("tripSkeleton.group")}>
      <PageHeaderSkeleton actions={1} />
      <div className={styles.statGrid}>
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className={styles.statCard}>
            <Skeleton variant="line" width="80px" />
            <Skeleton variant="text" width="48px" height={28} />
            <Skeleton variant="block" width="100%" height={6} />
          </div>
        ))}
      </div>
      <div className={styles.groupLayout}>
        <div>
          <Skeleton variant="text" width="120px" style={{ marginBottom: 16 }} />
          <div className={styles.memberGrid}>
            {Array.from({ length: 4 }, (_, i) => (
              <article key={i} className={styles.memberCard}>
                <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                  <Skeleton variant="circle" width={44} height={44} />
                  <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 6 }}>
                    <Skeleton variant="text" width="60%" />
                    <Skeleton variant="line" width="40%" />
                  </div>
                </div>
                <Skeleton variant="block" width="100%" height={6} />
                <Skeleton variant="line" width="70%" />
              </article>
            ))}
          </div>
        </div>
        <aside className={styles.groupSidebar}>
          {Array.from({ length: 2 }, (_, i) => (
            <div key={i} className={styles.sideCard}>
              <Skeleton variant="text" width="130px" />
              <Skeleton variant="line" />
              <Skeleton variant="block" width="100%" height={40} />
              <Skeleton variant="block" width="100%" height={36} />
            </div>
          ))}
        </aside>
      </div>
    </div>
  );
}

export function TripSettingsSkeleton() {
  const { t } = useTranslation();
  return (
    <div className={styles.pageScroll} role="status" aria-label={t("tripSkeleton.settings")}>
      <PageHeaderSkeleton actions={2} />
      <div className={styles.groupLayout}>
        <div className={styles.sideCard}>
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} variant="block" width="100%" height={i === 2 ? 72 : 40} />
          ))}
        </div>
        <div className={styles.sideCard}>
          <Skeleton variant="text" width="120px" />
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} variant="block" width="100%" height={48} />
          ))}
        </div>
      </div>
    </div>
  );
}

const SECTION_SKELETONS: Record<TripWorkspaceSection, () => ReactElement> = {
  chat: TripChatSkeleton,
  route: TripRouteSkeleton,
  locations: TripLocationsSkeleton,
  budget: TripBudgetSkeleton,
  booking: TripBookingSkeleton,
  calendar: TripCalendarSkeleton,
  notes: TripNotesSkeleton,
  group: TripGroupSkeleton,
  settings: TripSettingsSkeleton,
};

export function TripPageSkeleton({ section }: { section: TripWorkspaceSection }) {
  const Component = SECTION_SKELETONS[section] ?? TripChatSkeleton;
  return <Component />;
}
