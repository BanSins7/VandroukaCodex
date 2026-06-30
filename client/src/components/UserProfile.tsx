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
        label: t("homeExtra.trips", "Поездок"),
        value: String(trips.length || 0),
        icon: Calendar,
      },
      {
        label: t("planner.budget", "Бюджет"),
        value: totalBudget > 0 ? `${totalBudget}` : "—",
        icon: Receipt,
        suffix: totalBudget > 0 ? "BYN" : undefined,
      },
      {
        label: t("homeExtra.members", "Участников"),
        value: totalMembers ? String(totalMembers) : "—",
        icon: Users,
      },
      {
        label: t("home.routePoints", "Точек"),
        value: routePoints.length ? String(routePoints.length) : "—",
        icon: MapPin,
      },
    ];
  }, [trips.length, totalBudget, totalMembers, routePoints.length, t]);

  const achievements = useMemo(() => [
    { id: 1, name: t("profile.ach1", "Первая поездка"), icon: "🎉", unlocked: trips.length >= 1 },
    { id: 2, name: t("profile.ach2", "3 маршрута"), icon: "🗺️", unlocked: trips.length >= 3 },
    { id: 3, name: t("profile.ach3", "Планировщик"), icon: "📋", unlocked: trips.some((tr) => tr.routePoints.length >= 3) },
    { id: 4, name: t("profile.ach4", "Исследователь"), icon: "🏰", unlocked: trips.some((tr) => tr.routePoints.length >= 5) },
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
    showToast.success(t("profile.updated", "Профиль обновлён"));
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
                aria-label={t("common.close", "Закрыть")}
                title={t("common.close", "Закрыть")}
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
                  alt={user?.name ?? t("auth.profile", "Профиль")}
                  className={styles.avatar}
                />
                <button
                  type="button"
                  className={styles.cameraButton}
                  aria-label={t("profile.changePhoto", "Изменить фото")}
                  title={t("profile.changePhoto", "Изменить фото")}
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
                      showToast.error("Файл слишком большой. Максимум 5 MB.");
                      e.target.value = "";
                      return;
                    }
                    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
                      showToast.error("Недопустимый формат. Используйте JPG, PNG или WebP.");
                      e.target.value = "";
                      return;
                    }
                    setUploadingAvatar(true);
                    try {
                      await uploadAvatar(file);
                      showToast.success("Фото профиля обновлено");
                    } catch (err: any) {
                      showToast.error(err?.message || "Ошибка при загрузке");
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
                    {t("auth.guestTitle", "Войдите, чтобы сохранить маршруты")}
                  </h2>
                  <p className={styles.guestSubtitle}>
                    {t("auth.guestHint", "Создайте аккаунт и получите доступ к истории маршрутов, группам, смете и экспорту в PDF.")}
                  </p>
                  <div className={styles.guestActions}>
                    <Button
                      onClick={() => { onClose(); router.push(withLocale("/register", locale)); }}
                    >
                      <UserPlus size={16} />
                      {t("auth.register", "Создать аккаунт")}
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => { onClose(); router.push(withLocale("/auth", locale)); }}
                    >
                      <LogIn size={16} />
                      {t("auth.login", "Войти")}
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
                          aria-label={t("auth.name", "Имя")}
                          placeholder={t("auth.name", "Имя")}
                        />
                        <input
                          type="email"
                          value={editEmail}
                          onChange={(e) => setEditEmail(e.target.value)}
                          className={styles.emailInput}
                          aria-label={t("auth.email", "Email")}
                          placeholder={t("auth.email", "Email")}
                        />
                        <textarea
                          value={editBio}
                          onChange={(e) => setEditBio(e.target.value)}
                          className={styles.bioTextarea}
                          rows={2}
                          aria-label={t("profile.bio", "О себе")}
                          placeholder={t("profile.bioPlaceholder", "Расскажите о себе…")}
                        />
                      </div>
                    ) : (
                      <div className={styles.infoDisplay}>
                        <h1>{user?.name ?? t("common.traveler", "Путешественник")}</h1>
                        <p className={styles.email}>{user?.email ?? "—"}</p>
                        {editBio && <p className={styles.bio}>{editBio}</p>}
                      </div>
                    )}
                  </div>
                  {isEditing ? (
                    <div className={styles.editActions}>
                      <Button size="sm" onClick={handleSave}>
                        <Save size={16} /> {t("common.save", "Сохранить")}
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => setIsEditing(false)}>
                        {t("common.cancel", "Отмена")}
                      </Button>
                    </div>
                  ) : (
                    <Button size="sm" variant="outline" onClick={handleStartEdit}>
                      <Edit2 size={16} /> {t("common.edit", "Редактировать")}
                    </Button>
                  )}
                </div>
              </div>

              {/* Theme toggle */}
              <button type="button" className={styles.themeToggle} onClick={toggleTheme}>
                {isDark ? <Moon size={18} /> : <Sun size={18} />}
                <span>{isDark ? t("theme.dark", "Тёмная тема") : t("theme.light", "Светлая тема")}</span>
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
                <h2>{t("home.overview", "Обзор")}</h2>
                {!currentRoute ? (
                  <Card className={styles.routeEmpty}>
                    <Award size={28} />
                    <p>{t("home.startPlanning", "Начните планирование вашего путешествия по Беларуси")}</p>
                    <Button size="sm" onClick={() => navigate("/dashboard/chat")}>
                      {t("home.createRoute", "Создать маршрут")}
                    </Button>
                  </Card>
                ) : (
                  <Card className={styles.routeCard}>
                    <div className={styles.routeHead}>
                      <div>
                        <h3>{currentRoute.destination || activeTrip?.name}</h3>
                        <p>{currentRoute.description || `${routePoints.length} ${t("home.routePoints", "точек в маршруте")}`}</p>
                      </div>
                      <Badge tone="success" size="sm">{t("home.active", "Активен")}</Badge>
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
                        <MapIcon size={14} /> {t("map.openMap", "Открыть карту")}
                      </Button>
                    </div>
                  </Card>
                )}
              </div>

              {/* Groups & Trips widget */}
              <div className={styles.groupsSection}>
                <div className={styles.sectionHead}>
                  <h2>{t("homeExtra.groupsAndTrips", "Группы и поездки")}</h2>
                  <button type="button" className={styles.sectionLink} onClick={() => navigate("/dashboard/groups")}>
                    {t("homeExtra.seeAll", "Все")} <ChevronRight size={12} />
                  </button>
                </div>

                {tripsWithGroups.length === 0 ? (
                  <Card className={styles.routeEmpty}>
                    <Users size={28} />
                    <p>{t("homeExtra.inviteFriendsHint", "Пригласите друзей и планируйте поездки вместе")}</p>
                    <Button size="sm" variant="outline" onClick={() => navigate("/dashboard/groups")}>
                      {t("homeExtra.createGroup", "Создать группу")}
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
                            <Badge tone="success" size="sm">{t("homeExtra.routeStatus", "Маршрут")}</Badge>
                          ) : (
                            <Badge tone="neutral" size="sm">{t("homeExtra.planningStatus", "Планируется")}</Badge>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Achievements */}
              <div className={styles.achievementsSection}>
                <h2>{t("profile.achievements", "Достижения")}</h2>
                <div className={styles.achievementsGrid}>
                  {achievements.map((a) => (
                    <Card
                      key={a.id}
                      className={`${styles.achievementCard} ${a.unlocked ? styles.unlocked : styles.locked}`}
                    >
                      <div className={styles.achievementIcon}>{a.icon}</div>
                      <div className={styles.achievementName}>{a.name}</div>
                      {a.unlocked && <div className={styles.achievementStatus}>{t("profile.achGot", "✓ Получено")}</div>}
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
