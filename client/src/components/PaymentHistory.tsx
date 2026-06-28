"use client";

import { useState, useMemo } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  Plus, Trash2, Check, X, Filter,
  Plane, Hotel, Car, Utensils, Ticket, MoreHorizontal,
  TrendingUp, Users, CreditCard, ChevronDown,
} from "lucide-react";
import { v4 as uuidv4 } from "uuid";
import { useTripsStore, TripBooking, TripMember } from "../store/tripsStore";
import { useShallow } from "zustand/react/shallow";
import { useAuthStore } from "../store/authStore";
import { formatCurrency } from "../lib/utils";
import { cn } from "../lib/utils";
import { Badge, Avatar } from "./ui";
import { showToast } from "../lib/toast";
import { useTranslation } from "react-i18next";
import styles from "./PaymentHistory.module.scss";

// ── Constants ─────────────────────────────────────────────────────────────────

const CATEGORY_ICONS: Record<TripBooking["category"], React.ReactNode> = {
  transport:     <Plane size={14} />,
  accommodation: <Hotel size={14} />,
  food:          <Utensils size={14} />,
  activities:    <Ticket size={14} />,
  other:         <MoreHorizontal size={14} />,
};

const CATEGORY_LABELS: Record<TripBooking["category"], string> = {
  transport:     "Транспорт",
  accommodation: "Проживание",
  food:          "Еда",
  activities:    "Активности",
  other:         "Прочее",
};

const CATEGORY_TONES: Record<TripBooking["category"], "brand" | "info" | "warning" | "success" | "neutral"> = {
  transport:     "brand",
  accommodation: "info",
  food:          "warning",
  activities:    "success",
  other:         "neutral",
};

const STATUS_LABELS: Record<TripBooking["status"], string> = {
  pending:   "Ожидает",
  confirmed: "Подтверждён",
  cancelled: "Отменён",
};

const STATUS_TONES: Record<TripBooking["status"], "warning" | "success" | "danger"> = {
  pending:   "warning",
  confirmed: "success",
  cancelled: "danger",
};

const CURRENCIES: TripBooking["currency"][] = ["BYN", "EUR", "USD", "RUB"];
const CATEGORIES = Object.keys(CATEGORY_LABELS) as TripBooking["category"][];

// ── Add payment form ──────────────────────────────────────────────────────────

interface AddPaymentFormProps {
  tripId: string;
  currentUserId: string;
  members: Array<{ id: string; name: string }>;
  onClose: () => void;
}

function AddPaymentForm({ tripId, currentUserId, members, onClose }: AddPaymentFormProps) {
  const { t } = useTranslation();
  const addBooking = useTripsStore((s) => s.addBooking);
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState<TripBooking["currency"]>("BYN");
  const [category, setCategory] = useState<TripBooking["category"]>("other");
  const [paidBy, setPaidBy] = useState(currentUserId);
  const [splitWith, setSplitWith] = useState<string[]>(members.map((m) => m.id));
  const [description, setDescription] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const allParticipants = [
    { id: currentUserId, name: "Вы" },
    ...members.filter((m) => m.id !== currentUserId),
  ];

  const toggleSplit = (id: string) => {
    setSplitWith((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (!title.trim()) next.title = "Укажите название";
    const num = parseFloat(amount);
    if (!amount || isNaN(num) || num <= 0) next.amount = "Введите сумму больше 0";
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    addBooking(tripId, {
      id: uuidv4(),
      type: category === "transport" ? "ticket" : category === "accommodation" ? "hotel" : "other",
      title: title.trim(),
      description: description.trim() || undefined,
      amount: num,
      currency,
      paidBy,
      splitWith,
      status: "confirmed",
      category,
      createdAt: new Date().toISOString(),
    });

    showToast.success(t("paymentHistoryExtra.added"));
    onClose();
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 8 }}
      className={styles.addForm}
    >
      <div className={styles.addFormHeader}>
        <h3>Добавить платёж</h3>
        <button type="button" className={styles.closeBtn} onClick={onClose} aria-label="Закрыть">
          <X size={16} />
        </button>
      </div>

      <form onSubmit={handleSubmit} className={styles.form} noValidate>
        {/* Title */}
        <div className={styles.field}>
          <label className={styles.label} htmlFor="pay-title">Название *</label>
          <input
            id="pay-title"
            className={cn(styles.input, errors.title && styles.inputError)}
            placeholder="Билеты на поезд, ужин в ресторане…"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          {errors.title && <span className={styles.fieldError}>{errors.title}</span>}
        </div>

        {/* Amount + currency */}
        <div className={styles.fieldRow}>
          <div className={styles.field} style={{ flex: 2 }}>
            <label className={styles.label} htmlFor="pay-amount">Сумма *</label>
            <input
              id="pay-amount"
              type="number"
              min="0"
              step="0.01"
              className={cn(styles.input, errors.amount && styles.inputError)}
              placeholder="0.00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
            {errors.amount && <span className={styles.fieldError}>{errors.amount}</span>}
          </div>
          <div className={styles.field} style={{ flex: 1 }}>
            <label className={styles.label} htmlFor="pay-currency">Валюта</label>
            <select
              id="pay-currency"
              className={styles.select}
              value={currency}
              onChange={(e) => setCurrency(e.target.value as TripBooking["currency"])}
            >
              {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
        </div>

        {/* Category */}
        <div className={styles.field}>
          <label className={styles.label}>Категория</label>
          <div className={styles.categoryPicker}>
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                className={cn(styles.catBtn, category === cat && styles.catBtnActive)}
                onClick={() => setCategory(cat)}
              >
                {CATEGORY_ICONS[cat]}
                <span>{CATEGORY_LABELS[cat]}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Paid by */}
        <div className={styles.field}>
          <label className={styles.label} htmlFor="pay-paidby">Оплатил</label>
          <select
            id="pay-paidby"
            className={styles.select}
            value={paidBy}
            onChange={(e) => setPaidBy(e.target.value)}
          >
            {allParticipants.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </div>

        {/* Split with */}
        {allParticipants.length > 1 && (
          <div className={styles.field}>
            <label className={styles.label}>Разделить между</label>
            <div className={styles.splitPicker}>
              {allParticipants.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={cn(styles.splitBtn, splitWith.includes(p.id) && styles.splitBtnActive)}
                  onClick={() => toggleSplit(p.id)}
                >
                  {splitWith.includes(p.id) && <Check size={11} />}
                  {p.name}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Description */}
        <div className={styles.field}>
          <label className={styles.label} htmlFor="pay-desc">Комментарий</label>
          <input
            id="pay-desc"
            className={styles.input}
            placeholder="Необязательно"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        <div className={styles.formActions}>
          <button type="button" className={styles.cancelBtn} onClick={onClose}>Отмена</button>
          <button type="submit" className={styles.submitBtn}>
            <Plus size={14} /> Добавить
          </button>
        </div>
      </form>
    </motion.div>
  );
}

// ── Payment item ──────────────────────────────────────────────────────────────

interface PaymentItemProps {
  booking: TripBooking;
  participants: Array<{ id: string; name: string; avatar?: string }>;
  currentUserId: string;
  onDelete: () => void;
  onStatusChange: (status: TripBooking["status"]) => void;
}

function PaymentItem({ booking, participants, currentUserId, onDelete, onStatusChange }: PaymentItemProps) {
  const { t } = useTranslation();
  const [menuOpen, setMenuOpen] = useState(false);

  const payer = participants.find((p) => p.id === booking.paidBy);
  const payerName = booking.paidBy === currentUserId ? t("estimates.you") : (payer?.name ?? t("groups.members"));
  const splitCount = booking.splitWith.length || 1;
  const perPerson = booking.amount / splitCount;

  const date = new Date(booking.createdAt).toLocaleDateString("ru-RU", {
    day: "numeric", month: "short",
  });

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97 }}
      className={cn(styles.item, booking.status === "cancelled" && styles.itemCancelled)}
    >
      {/* Icon */}
      <div className={cn(styles.itemIcon, styles[`icon_${booking.category}`])}>
        {CATEGORY_ICONS[booking.category]}
      </div>

      {/* Body */}
      <div className={styles.itemBody}>
        <div className={styles.itemTop}>
          <span className={styles.itemTitle}>{booking.title}</span>                          <span className={cn(styles.itemAmount, booking.status === "cancelled" && styles.itemAmountCancelled)}>
                            {formatCurrency(booking.amount, booking.currency)}
                          </span>
        </div>

        <div className={styles.itemMeta}>
          <Badge tone={CATEGORY_TONES[booking.category]} size="sm">
            {CATEGORY_LABELS[booking.category]}
          </Badge>
          <Badge tone={STATUS_TONES[booking.status]} size="sm">
            {STATUS_LABELS[booking.status]}
          </Badge>
          <span className={styles.itemDate}>{date}</span>
          <span className={styles.itemPayer}>
            Оплатил: <strong>{payerName}</strong>
          </span>
          {splitCount > 1 && (
            <span className={styles.itemSplit}>                            <Users size={10} /> {splitCount} чел. · {formatCurrency(perPerson, booking.currency)}/чел.
            </span>
          )}
        </div>

        {booking.description && (
          <p className={styles.itemDesc}>{booking.description}</p>
        )}
      </div>

      {/* Actions */}
      <div className={styles.itemActions}>
        <button
          type="button"
          className={styles.menuBtn}
          onClick={() => setMenuOpen((v) => !v)}
          aria-label="Действия"
        >
          <ChevronDown size={14} />
        </button>

        <AnimatePresence>
          {menuOpen && (
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: -4 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className={styles.menu}
            >
              {booking.status !== "confirmed" && (
                <button
                  type="button"
                  className={styles.menuItem}
                  onClick={() => { onStatusChange("confirmed"); setMenuOpen(false); }}
                >
                  <Check size={13} /> Подтвердить
                </button>
              )}
              {booking.status !== "cancelled" && (
                <button
                  type="button"
                  className={styles.menuItem}
                  onClick={() => { onStatusChange("cancelled"); setMenuOpen(false); }}
                >
                  <X size={13} /> Отменить
                </button>
              )}
              <button
                type="button"
                className={cn(styles.menuItem, styles.menuItemDanger)}
                onClick={() => { onDelete(); setMenuOpen(false); }}
              >
                <Trash2 size={13} /> Удалить
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

type FilterStatus = "all" | TripBooking["status"];
type FilterCategory = "all" | TripBooking["category"];

interface PaymentHistoryProps {
  tripId: string;
}

export function PaymentHistory({ tripId }: PaymentHistoryProps) {
  const { t } = useTranslation();
  const trip = useTripsStore((s) => s.trips.find((t) => t.id === tripId));
  const { addBooking, updateBooking, removeBooking } = useTripsStore(
    useShallow((s) => ({
      addBooking: s.addBooking,
      updateBooking: s.updateBooking,
      removeBooking: s.removeBooking,
    }))
  );
  const { user } = useAuthStore();
  const bookings = trip?.bookings ?? [];
  const members = trip?.members ?? [];

  const allParticipants = useMemo(() => [
    { id: user?.id ?? "me", name: "Вы", avatar: user?.avatar },
    ...members.filter((m) => m.id !== user?.id).map((m) => ({
      id: m.id, name: m.name, avatar: m.avatar,
    })),
  ], [user, members]);

  const [showAddForm, setShowAddForm] = useState(false);
  const [filterStatus, setFilterStatus] = useState<FilterStatus>("all");
  const [filterCategory, setFilterCategory] = useState<FilterCategory>("all");
  const [filterPayer, setFilterPayer] = useState<string>("all");

  // ── Filtered & sorted ────────────────────────────────────────────────────────
  const filtered = useMemo(() => {
    return bookings
      .filter((b) => filterStatus === "all" || b.status === filterStatus)
      .filter((b) => filterCategory === "all" || b.category === filterCategory)
      .filter((b) => filterPayer === "all" || b.paidBy === filterPayer)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [bookings, filterStatus, filterCategory, filterPayer]);

  // ── Stats ────────────────────────────────────────────────────────────────────
  const stats = useMemo(() => {
    const active = bookings.filter((b) => b.status !== "cancelled");
    const total = active.reduce((s, b) => s + b.amount, 0);

    // Кто сколько заплатил
    const byPayer: Record<string, number> = {};
    active.forEach((b) => {
      byPayer[b.paidBy] = (byPayer[b.paidBy] ?? 0) + b.amount;
    });

    // Кто сколько должен (равное деление)
    const balances: Record<string, number> = {};
    active.forEach((b) => {
      const splitCount = b.splitWith.length || 1;
      const share = b.amount / splitCount;
      b.splitWith.forEach((uid) => {
        balances[uid] = (balances[uid] ?? 0) - share;
      });
      balances[b.paidBy] = (balances[b.paidBy] ?? 0) + b.amount;
    });

    // По категориям
    const byCategory: Record<string, number> = {};
    active.forEach((b) => {
      byCategory[b.category] = (byCategory[b.category] ?? 0) + b.amount;
    });

    return { total, byPayer, balances, byCategory, count: active.length };
  }, [bookings]);

  const hasFilters = filterStatus !== "all" || filterCategory !== "all" || filterPayer !== "all";

  return (
    <div className={styles.root}>
      {/* ── Header ── */}
      <div className={styles.header}>
        <div className={styles.headerLeft}>
          <h2>История платежей</h2>
          {stats.count > 0 && (
            <span className={styles.countBadge}>{stats.count}</span>
          )}
        </div>
        <button
          type="button"
          className={styles.addBtn}
          onClick={() => setShowAddForm((v) => !v)}
        >
          <Plus size={14} />
          Добавить
        </button>
      </div>

      {/* ── Add form ── */}
      <AnimatePresence>
        {showAddForm && (
          <AddPaymentForm
            tripId={tripId}
            currentUserId={user?.id ?? "me"}
            members={members}
            onClose={() => setShowAddForm(false)}
          />
        )}
      </AnimatePresence>

      {/* ── Stats strip ── */}
      {stats.count > 0 && (
        <div className={styles.statsStrip}>
          <div className={styles.statItem}>
            <CreditCard size={14} className={styles.statIcon} />
            <div>
              <div className={styles.statLabel}>Всего потрачено</div>
              <div className={styles.statValue}>{formatCurrency(stats.total)}</div>
            </div>
          </div>

          {Object.entries(stats.byCategory)
            .sort(([, a], [, b]) => b - a)
            .slice(0, 3)
            .map(([cat, amount]) => (
              <div key={cat} className={styles.statItem}>
                <span className={cn(styles.statCatIcon, styles[`icon_${cat}`])}>
                  {CATEGORY_ICONS[cat as TripBooking["category"]]}
                </span>
                <div>
                  <div className={styles.statLabel}>{CATEGORY_LABELS[cat as TripBooking["category"]]}</div>
                  <div className={styles.statValue}>{formatCurrency(amount)}</div>
                </div>
              </div>
            ))}
        </div>
      )}

      {/* ── Balances ── */}
      {stats.count > 0 && allParticipants.length > 1 && (
        <div className={styles.balances}>
          <div className={styles.balancesTitle}>
            <TrendingUp size={13} /> Баланс участников
          </div>
          <div className={styles.balancesList}>
            {allParticipants.map((p) => {
              const balance = stats.balances[p.id] ?? 0;
              const isPositive = balance > 0;
              const isNeutral = Math.abs(balance) < 0.01;
              return (
                <div key={p.id} className={styles.balanceItem}>
                  <Avatar
                    src={p.avatar ?? `https://api.dicebear.com/7.x/avataaars/svg?seed=${p.id}`}
                    name={p.name}
                    alt={p.name}
                    size="sm"
                    className={styles.balanceAvatar}
                  />
                  <span className={styles.balanceName}>{p.name}</span>
                  <span className={cn(
                    styles.balanceAmount,
                    isNeutral ? styles.balanceNeutral :
                    isPositive ? styles.balancePositive : styles.balanceNegative
                  )}>
                    {isNeutral ? "—" : (isPositive ? "+" : "") + formatCurrency(Math.abs(balance))}
                  </span>
                </div>
              );
            })}
          </div>
          <p className={styles.balancesNote}>
            + получит обратно · − должен остальным
          </p>
        </div>
      )}

      {/* ── Filters ── */}
      {bookings.length > 0 && (
        <div className={styles.filters}>
          <Filter size={13} className={styles.filterIcon} />

          <select
            className={styles.filterSelect}
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value as FilterStatus)}
            aria-label="Фильтр по статусу"
          >
            <option value="all">Все статусы</option>
            {(Object.keys(STATUS_LABELS) as TripBooking["status"][]).map((s) => (
              <option key={s} value={s}>{STATUS_LABELS[s]}</option>
            ))}
          </select>

          <select
            className={styles.filterSelect}
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value as FilterCategory)}
            aria-label="Фильтр по категории"
          >
            <option value="all">Все категории</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>
            ))}
          </select>

          {allParticipants.length > 1 && (
            <select
              className={styles.filterSelect}
              value={filterPayer}
              onChange={(e) => setFilterPayer(e.target.value)}
              aria-label="Фильтр по плательщику"
            >
              <option value="all">Все плательщики</option>
              {allParticipants.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          )}

          {hasFilters && (
            <button
              type="button"
              className={styles.clearFilters}
              onClick={() => { setFilterStatus("all"); setFilterCategory("all"); setFilterPayer("all"); }}
            >
              <X size={12} /> Сбросить
            </button>
          )}
        </div>
      )}

      {/* ── List ── */}
      {bookings.length === 0 ? (
        <div className={styles.empty}>
          <CreditCard size={32} className={styles.emptyIcon} />
          <p className={styles.emptyTitle}>Платежей пока нет</p>
          <p className={styles.emptyHint}>
            Добавьте первый платёж — билеты, отель, ужин или любой другой расход поездки.
          </p>
          <button type="button" className={styles.emptyAddBtn} onClick={() => setShowAddForm(true)}>
            <Plus size={14} /> Добавить платёж
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className={styles.empty}>
          <p className={styles.emptyTitle}>{t("groupChatExtra.nothingFound")}</p>
          <p className={styles.emptyHint}>Попробуйте изменить фильтры</p>
        </div>
      ) : (
        <div className={styles.list}>
          <AnimatePresence mode="popLayout">
            {filtered.map((booking) => (
              <PaymentItem
                key={booking.id}
                booking={booking}
                participants={allParticipants}
                currentUserId={user?.id ?? "me"}
                onDelete={() => {
                  removeBooking(tripId, booking.id);
                  showToast.success(t("paymentHistoryExtra.deleted"));
                }}
                onStatusChange={(status) => {
                  updateBooking(tripId, booking.id, { status });
                  showToast.success(status === "confirmed" ? t("paymentHistoryExtra.confirmed") : t("paymentHistoryExtra.cancelled"));
                }}
              />
            ))}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}
