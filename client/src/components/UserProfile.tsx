"use client";

import { motion, AnimatePresence } from "motion/react";
import { useMemo, useRef, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import {
  Camera,
  MapPin,
  Calendar,
  Award,
  Edit2,
  Save,
  X,
  Map as MapIcon,
  Users,
  Receipt,
  ChevronRight,
  LogIn,
  UserPlus,
  Sun,
  Moon,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { Card, Button, SafeImage } from "./ui";
import { Badge } from "./ui";
import { showToast } from "../lib/toast";
import { useAuthStore, type User } from "../store/authStore";
import { useTripsStore } from "../store/tripsStore";
import { useTheme } from "../contexts/ThemeContext";
import { DEFAULT_LOCALE, getLocaleFromPath, withLocale } from "../i18n/locales";
import styles from "./UserProfile.module.scss";

interface UserProfileProps {
  isOpen: boolean;
  onClose: () => void;
}

export function UserProfile({ isOpen, onClose }: UserProfileProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const pathname = usePathname();
  const locale = getLocaleFromPath(pathname ?? "/") ?? DEFAULT_LOCALE;
  const { user, updateProfile, uploadAvatar, isGuest } = useAuthStore();
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const activeTripId = useTripsStore((s) => s.activeTrip);
  const trips = useTripsStore((s) => s.trips);
  const activeTrip = useTripsStore((s) =>
    s.activeTrip ? s.trips.find((tr) => tr.id === s.activeTrip) ?? null : null
  );
  const currentRoute = activeTrip?.route ?? null;
  const routePoints = currentRoute?.points ?? [];

  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState(user?.name ?? "");
  const [editEmail, setEditEmail] = useState(user?.email ?? "");
  const [editBio, setEditBio] = useState("");
  const totalBudget = useMemo(
    () => trips.reduce((s, tr) => s + (tr.totalBudget ?? 0), 0),
    [trips]
  );
  const totalMembers = useMemo(
    () => trips.reduce((s, tr) => s + (tr.members?.length ?? 0), 0),
    [trips]
  );

  const stats = useMemo(() => {
    return [
      {
        label: t("homeExtra.trips"),
        value: String(trips.length || 0),
        icon: Calendar,
      },
      {
        label: t("planner.budget"),
        value: totalBudget > 0 ? `${totalBudget}` : "—",
        icon: Receipt,
        suffix: totalBudget > 0 ? "BYN" : undefined,
      },
      {
        label: t("homeExtra.members"),
        value: totalMembers ? String(totalMembers) : "—",
        icon: Users,
      },
      {
        label: t("home.routePoints"),
        value: routePoints.length ? String(routePoints.length) : "—",
        icon: MapPin,
      },
    ];
  }, [trips.length, totalBudget, totalMembers, routePoints.length, t]);

  const achievements = useMemo(() => [
    { id: 1, name: t("profile.ach1"), icon: "🎉", unlocked: trips.length >= 1 },
    { id: 2, name: t("profile.ach2"), icon: "🗺️", unlocked: trips.length >= 3 },
    { id: 3, name: t("profile.ach3"), icon: "📋", unlocked: trips.some((tr) => tr.routePoints.length >= 3) },
    { id: 4, name: t("profile.ach4"), icon: "🏰", unlocked: trips.some((tr) => tr.routePoints.length >= 5) },
  ], [trips, t]);

  const tripsWithGroups = useMemo(
    () =>
      trips
        .filter((tr) => (tr.members?.length ?? 0) > 0 || tr.route)
        .slice(0, 4),
    [trips]
  );

  const handleSave = () => {
    if (!editName.trim()) return;
    updateProfile({ name: editName });
    setIsEditing(false);
    showToast.success(t("profile.updated"));
  };

  const handleStartEdit = () => {
    setEditName(user?.name ?? "");
    setEditEmail(user?.email ?? "");
    setIsEditing(true);
  };

  const navigate = (path: string) => {
    onClose();
    router.push(withLocale(path, locale));
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className={styles.overlay}
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            onClick={(e) => e.stopPropagation()}
            className={styles.modal}
          >
            {/* Header */}
            <div className={styles.cover}>
              <button
                type="button"
                onClick={onClose}
                className={styles.closeButton}
                aria-label={t("common.close")}
                title={t("common.close")}
              >
                <X size={20} />
              </button>
            </div>

            {/* Avatar */}
            <div className={styles.avatarSection}>
              <div className={styles.avatarWrapper}>
                <SafeImage
                  variant="avatar"
                  src={user?.avatar ?? `https://api.dicebear.com/7.x/avataaars/svg?seed=${user?.email ?? "user"}`}
                  name={user?.name}
                  alt={user?.name ?? t("auth.profile")}
                  className={styles.avatar}
                />
                <button
                  type="button"
                  className={styles.cameraButton}
                  aria-label={t("profile.changePhoto")}
                  title={t("profile.changePhoto")}
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingAvatar}
                >
                  <Camera size={18} />
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className={styles.fileInput}
                  style={{ display: "none" }}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const maxSize = 5 * 1024 * 1024;
                    if (file.size > maxSize) {
                      showToast.error(t("profile.avatarTooLarge"));
                      e.target.value = "";
                      return;
                    }
                    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
                      showToast.error(t("profile.avatarInvalidFormat"));
                      e.target.value = "";
                      return;
                    }
                    setUploadingAvatar(true);
                    try {
                      await uploadAvatar(file);
                      showToast.success(t("profile.avatarUpdated"));
                    } catch (err: any) {
                      showToast.error(err?.message || t("profile.avatarUploadError"));
                    } finally {
                      setUploadingAvatar(false);
                      e.target.value = "";
                    }
                  }}
                />
              </div>
            </div>

            {/* Content */}
            <div className={styles.content}>
              {/* Guest CTA */}
              {isGuest && (
                <div className={styles.guestBanner}>
                  <div className={styles.guestEmoji}>👋</div>
                  <h2 className={styles.guestTitle}>
                    {t("auth.guestTitle")}
                  </h2>
                  <p className={styles.guestSubtitle}>
                    {t("auth.guestHint")}
                  </p>
                  <div className={styles.guestActions}>
                    <Button
                      onClick={() => { onClose(); router.push(withLocale("/register", locale)); }}
                    >
                      <UserPlus size={16} />
                      {t("auth.register")}
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => { onClose(); router.push(withLocale("/auth", locale)); }}
                    >
                      <LogIn size={16} />
                      {t("auth.login")}
                    </Button>
                  </div>
                </div>
              )}

              {/* Basic Info */}
              <div>
                <div className={styles.infoSection}>
                  <div className={styles.infoContent}>
                    {isEditing ? (
                      <div className={styles.editForm}>
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className={styles.nameInput}
                          aria-label={t("auth.name")}
                          placeholder={t("auth.name")}
                        />
                        <input
                          type="email"
                          value={editEmail}
                          onChange={(e) => setEditEmail(e.target.value)}
                          className={styles.emailInput}
                          aria-label={t("auth.email")}
                          placeholder={t("auth.email")}
                        />
                        <textarea
                          value={editBio}
                          onChange={(e) => setEditBio(e.target.value)}
                          className={styles.bioTextarea}
                          rows={2}
                          aria-label={t("profile.bio")}
                          placeholder={t("profile.bioPlaceholder")}
                        />
                      </div>
                    ) : (
                      <div className={styles.infoDisplay}>
                        <h1>{user?.name ?? t("common.traveler")}</h1>
                        <p className={styles.email}>{user?.email ?? "—"}</p>
                        {editBio && <p className={styles.bio}>{editBio}</p>}
                      </div>
                    )}
                  </div>
                  {isEditing ? (
                    <div className={styles.editActions}>
                      <Button size="sm" onClick={handleSave}>
                        <Save size={16} /> {t("common.save")}
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => setIsEditing(false)}>
                        {t("common.cancel")}
                      </Button>
                    </div>
                  ) : (
                    <Button size="sm" variant="outline" onClick={handleStartEdit}>
                      <Edit2 size={16} /> {t("common.edit")}
                    </Button>
                  )}
                </div>
              </div>

              {/* Theme toggle */}
              <button type="button" className={styles.themeToggle} onClick={toggleTheme}>
                {isDark ? <Moon size={18} /> : <Sun size={18} />}
                <span>{isDark ? t("theme.dark") : t("theme.light")}</span>
              </button>

              {/* Stats */}
              <div className={styles.statsGrid}>
                {stats.map((stat) => {
                  const Icon = stat.icon;
                  return (
                    <Card key={stat.label} className={styles.statCard}>
                      <Icon size={24} />
                      <div className={styles.statValue}>
                        {stat.value}
                        {stat.suffix && <span className={styles.statSuffix}> {stat.suffix}</span>}
                      </div>
                      <div className={styles.statLabel}>{stat.label}</div>
                    </Card>
                  );
                })}
              </div>

              {/* Current Route */}
              <div className={styles.routeSection}>
                <h2>{t("home.overview")}</h2>
                {!currentRoute ? (
                  <Card className={styles.routeEmpty}>
                    <Award size={28} />
                    <p>{t("home.startPlanning")}</p>
                    <Button size="sm" onClick={() => navigate("/dashboard/chat")}>
                      {t("home.createRoute")}
                    </Button>
                  </Card>
                ) : (
                  <Card className={styles.routeCard}>
                    <div className={styles.routeHead}>
                      <div>
                        <h3>{currentRoute.destination || activeTrip?.name}</h3>
                        <p>{currentRoute.description || `${routePoints.length} ${t("home.routePoints")}`}</p>
                      </div>
                      <Badge tone="success" size="sm">{t("home.active")}</Badge>
                    </div>
                    {routePoints.length > 0 && (
                      <ul className={styles.pointList}>
                        {routePoints.slice(0, 5).map((p, i) => (
                          <li key={`${p.name}-${i}`}>
                            <span className={styles.pointIdx}>{i + 1}</span>
                            <span className={styles.pointName}>{p.name}</span>
                            <span className={styles.pointMeta}>{p.estimatedTime}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    <div className={styles.routeActions}>
                      <Button size="sm" variant="outline" onClick={() => navigate("/dashboard/map")}>
                        <MapIcon size={14} /> {t("map.openMap")}
                      </Button>
                    </div>
                  </Card>
                )}
              </div>

              {/* Groups & Trips widget */}
              <div className={styles.groupsSection}>
                <div className={styles.sectionHead}>
                  <h2>{t("homeExtra.groupsAndTrips")}</h2>
                  <button type="button" className={styles.sectionLink} onClick={() => navigate("/dashboard/groups")}>
                    {t("homeExtra.seeAll")} <ChevronRight size={12} />
                  </button>
                </div>

                {tripsWithGroups.length === 0 ? (
                  <Card className={styles.routeEmpty}>
                    <Users size={28} />
                    <p>{t("homeExtra.inviteFriendsHint")}</p>
                    <Button size="sm" variant="outline" onClick={() => navigate("/dashboard/groups")}>
                      {t("homeExtra.createGroup")}
                    </Button>
                  </Card>
                ) : (
                  <div className={styles.groupList}>
                    {tripsWithGroups.map((trip) => {
                      const memberCount = (trip.members?.length ?? 0) + 1;
                      const hasRoute = !!trip.route;
                      return (
                        <button
                          key={trip.id}
                          type="button"
                          className={styles.groupItem}
                          onClick={() => navigate(`/dashboard/groups?trip=${trip.id}`)}
                        >
                          <span className={styles.groupItemIcon}>
                            {hasRoute ? <MapIcon size={14} /> : <Users size={14} />}
                          </span>
                          <div className={styles.groupItemBody}>
                            <div className={styles.groupItemName}>{trip.name}</div>
                            <div className={styles.groupItemMeta}>
                              <span><Users size={10} /> {memberCount}</span>
                              {hasRoute && <span><MapIcon size={10} /> {trip.route!.destination}</span>}
                            </div>
                          </div>
                          {hasRoute ? (
                            <Badge tone="success" size="sm">{t("homeExtra.routeStatus")}</Badge>
                          ) : (
                            <Badge tone="neutral" size="sm">{t("homeExtra.planningStatus")}</Badge>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Achievements */}
              <div className={styles.achievementsSection}>
                <h2>{t("profile.achievements")}</h2>
                <div className={styles.achievementsGrid}>
                  {achievements.map((a) => (
                    <Card
                      key={a.id}
                      className={`${styles.achievementCard} ${a.unlocked ? styles.unlocked : styles.locked}`}
                    >
                      <div className={styles.achievementIcon}>{a.icon}</div>
                      <div className={styles.achievementName}>{a.name}</div>
                      {a.unlocked && <div className={styles.achievementStatus}>{t("profile.achGot")}</div>}
                    </Card>
                  ))}
                </div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
