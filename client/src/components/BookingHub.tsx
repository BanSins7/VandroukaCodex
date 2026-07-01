"use client";

import { useState } from "react";
import {
  Plane, Hotel, Car, Calendar, MapPin, Users, Search,
  ArrowRight, Headphones,
} from "lucide-react";
import { useSubscriptionStore } from "../store/subscriptionStore";
import { SubscriptionTier } from "../types/subscription";
import { UpgradeModal } from "./UpgradeModal";
import { useTranslation } from "react-i18next";
import { useTripsStore } from "../store/tripsStore";
import { useAuthGate } from "../hooks/useAuthGate";
import { showToast } from "../lib/toast";
import { cn } from "../lib/utils";
import {
  generateTransportBookingUrl,
  generateHotelBookingUrl,
  generateTransferBookingUrl,
} from "../lib/bookingUrls";
import styles from "./BookingHub.module.scss";
import { EscortRequestForm } from "./EscortRequestForm";

type BookingType = "tickets" | "hotels" | "transfer";

function openUrl(url: string | null): boolean {
  if (!url) return false;
  window.open(url, "_blank", "noopener,noreferrer");
  return true;
}

export function BookingHub() {
  const { t } = useTranslation();
  const { canUse } = useSubscriptionStore();
  const activeTripId = useTripsStore((s) => s.activeTrip);
  const activeTrip = useTripsStore((s) =>
    s.activeTrip ? s.trips.find((t) => t.id === s.activeTrip) ?? null : null
  );
  const destination = activeTrip?.route?.destination;
  const { ensureAuth, gate } = useAuthGate(
    t("authGate.descBooking", "Бронирование билетов и отелей доступно только в аккаунте.")
  );

  const [activeTab, setActiveTab] = useState<BookingType>("tickets");
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [showEscortForm, setShowEscortForm] = useState(false);

  const canBook = canUse("canBookTickets") || canUse("canBookHotels") || canUse("canOrderTransfer");

  const handleBookingAttempt = () => {
    if (!ensureAuth()) return false;
    if (!canBook) { setShowUpgradeModal(true); return false; }
    return true;
  };

  const tabs = [
    { id: "tickets" as BookingType, icon: Plane, label: t("booking.tickets") },
    { id: "hotels" as BookingType, icon: Hotel, label: t("booking.hotels") },
    { id: "transfer" as BookingType, icon: Car, label: t("booking.transfer") },
  ];

  return (
    <div className={styles.container}>
      <UpgradeModal
        isOpen={showUpgradeModal}
        onClose={() => setShowUpgradeModal(false)}
        requiredTier={SubscriptionTier.ESCORT}
        feature={t("booking.bookingModules")}
        onUpgrade={() => { setShowUpgradeModal(false); }}
      />

      {showEscortForm && (
        <EscortRequestForm
          tripId={activeTripId ?? null}
          onClose={() => setShowEscortForm(false)}
        />
      )}

      <div className={styles.header}>
        <div className={styles.headerText}>
          <h1 className={styles.title}>{t("booking.title")}</h1>
          <p className={styles.subtitle}>{t("booking.subtitle")}</p>
        </div>
      </div>

      {canBook && (
        <div className={styles.escortBanner}>
          <div className={styles.escortBannerIcon}><Headphones size={20} /></div>
          <div className={styles.escortBannerBody}>
            <h3 className={styles.escortBannerTitle}>{t("escort.bannerTitle", "Персональное сопровождение")}</h3>
            <p className={styles.escortBannerDesc}>{t("escort.bannerDesc", "Оставьте заявку — наш менеджер возьмёт на себя всё бронирование")}</p>
          </div>
          <button className={styles.escortBannerBtn} onClick={() => setShowEscortForm(true)}>
            {t("escort.requestBtn", "Оставить заявку")} <ArrowRight size={14} />
          </button>
        </div>
      )}

      <div className={styles.tabs}>
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={cn(styles.tab, activeTab === tab.id && styles.active)}
          >
            <tab.icon size={18} />
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      <div className={styles.content}>
        {activeTab === "tickets" && (
          <TicketsSearch onSearch={handleBookingAttempt} defaultTo={destination?.split("→").pop()?.trim()} />
        )}
        {activeTab === "hotels" && (
          <HotelsSearch onSearch={handleBookingAttempt} defaultCity={destination?.split("→").pop()?.trim()} />
        )}
        {activeTab === "transfer" && (
          <TransferSearch onSearch={handleBookingAttempt} defaultTo={destination?.split("→").pop()?.trim()} />
        )}
      </div>

      {!canBook && (
        <div className={styles.upgradeBanner}>
          <div className={styles.upgradeLeft}>
            <div className={styles.upgradeIcon}><Plane size={24} /></div>
            <div>
              <h3>{t("booking.availableEscort")}</h3>
              <p>{t("booking.escortDesc")}</p>
            </div>
          </div>
          <button className={styles.upgradeBtn} onClick={() => ensureAuth(() => setShowUpgradeModal(true))}>
            {t("booking.upgradeToEscort")} <ArrowRight size={16} />
          </button>
        </div>
      )}

      {gate}
    </div>
  );
}

// ── Search forms ─────────────────────────────────────────────────────────────

function TicketsSearch({ onSearch, defaultTo }: { onSearch: () => boolean; defaultTo?: string }) {
  const { t } = useTranslation();
  const [from, setFrom] = useState("MSQ");
  const [to, setTo] = useState(defaultTo || "");
  const [departDate, setDepartDate] = useState("");
  const [returnDate, setReturnDate] = useState("");
  const [adults, setAdults] = useState(1);

  return (
    <div className={styles.form}>
      <div className={styles.formGrid}>
        <Field icon={<MapPin size={15} />} label={t("booking.from")}>
          <input className={styles.input} placeholder={t("booking.placeholderMinsk")} aria-label={t("booking.from")} value={from} onChange={e => setFrom(e.target.value)} />
        </Field>
        <Field icon={<MapPin size={15} />} label={t("booking.to")}>
          <input className={styles.input} placeholder={t("booking.placeholderBrest")} aria-label={t("booking.to")} value={to} onChange={e => setTo(e.target.value)} />
        </Field>
        <Field icon={<Calendar size={15} />} label={t("booking.date")}>
          <input className={styles.input} type="date" aria-label={t("booking.date")} value={departDate} onChange={e => setDepartDate(e.target.value)} />
        </Field>
        <Field icon={<Calendar size={15} />} label={t("booking.returnDate")}>
          <input className={styles.input} type="date" aria-label={t("booking.returnDate")} value={returnDate} onChange={e => setReturnDate(e.target.value)} />
        </Field>
        <Field icon={<Users size={15} />} label={t("booking.passengers")}>
          <input className={styles.input} type="number" min="1" max="9" aria-label={t("booking.passengers")} value={adults} onChange={e => setAdults(Number(e.target.value))} />
        </Field>
      </div>
      <SearchButton onClick={() => {
        if (!onSearch()) return;
        if (!to.trim()) { showToast.error(t("booking.fillDestination")); return; }
        const url = generateTransportBookingUrl({
          mode: "flight",
          from: from || "Минск",
          to,
          departDate: departDate || undefined,
          returnDate: returnDate || undefined,
          passengers: adults,
        });
        if (!openUrl(url)) showToast.error(t("booking.urlError"));
      }}>
        <Search size={18} /> {t("booking.searchTickets")}
      </SearchButton>
    </div>
  );
}

function HotelsSearch({ onSearch, defaultCity }: { onSearch: () => boolean; defaultCity?: string }) {
  const { t } = useTranslation();
  const [city, setCity] = useState(defaultCity || "");
  const [checkIn, setCheckIn] = useState("");
  const [checkOut, setCheckOut] = useState("");
  const [guests, setGuests] = useState(2);
  const [rooms, setRooms] = useState(1);

  return (
    <div className={styles.form}>
      <div className={styles.formGrid}>
        <Field icon={<MapPin size={15} />} label={t("booking.city")} wide>
          <input className={styles.input} placeholder={t("booking.placeholderMinsk")} aria-label={t("booking.city")} value={city} onChange={e => setCity(e.target.value)} />
        </Field>
        <Field icon={<Calendar size={15} />} label={t("booking.checkIn")}>
          <input className={styles.input} type="date" aria-label={t("booking.checkIn")} value={checkIn} onChange={e => setCheckIn(e.target.value)} />
        </Field>
        <Field icon={<Calendar size={15} />} label={t("booking.checkOut")}>
          <input className={styles.input} type="date" aria-label={t("booking.checkOut")} value={checkOut} onChange={e => setCheckOut(e.target.value)} />
        </Field>
        <Field icon={<Users size={15} />} label={t("booking.guests")}>
          <input className={styles.input} type="number" min="1" max="30" aria-label={t("booking.guests")} value={guests} onChange={e => setGuests(Number(e.target.value))} />
        </Field>
        <Field icon={<Hotel size={15} />} label={t("booking.rooms")}>
          <input className={styles.input} type="number" min="1" max="30" aria-label={t("booking.rooms")} value={rooms} onChange={e => setRooms(Number(e.target.value))} />
        </Field>
      </div>
      <SearchButton onClick={() => {
        if (!onSearch()) return;
        if (!city.trim()) { showToast.error(t("booking.fillDestination")); return; }
        const url = generateHotelBookingUrl({
          city,
          checkIn: checkIn || undefined,
          checkOut: checkOut || undefined,
          guests,
          rooms,
        });
        if (!openUrl(url)) showToast.error(t("booking.urlError"));
      }}>
        <Search size={18} /> {t("booking.searchHotels")}
      </SearchButton>
    </div>
  );
}

function TransferSearch({ onSearch, defaultTo }: { onSearch: () => boolean; defaultTo?: string }) {
  const { t, i18n } = useTranslation();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState(defaultTo || "");

  return (
    <div className={styles.form}>
      <div className={styles.formGrid}>
        <Field icon={<MapPin size={15} />} label={t("booking.from")}>
          <input className={styles.input} placeholder={t("booking.transferFromPlaceholder")} aria-label={t("booking.from")} value={from} onChange={e => setFrom(e.target.value)} />
        </Field>
        <Field icon={<MapPin size={15} />} label={t("booking.to")}>
          <input className={styles.input} placeholder={t("booking.transferToPlaceholder")} aria-label={t("booking.to")} value={to} onChange={e => setTo(e.target.value)} />
        </Field>
      </div>
      <p className={styles.transferNote}>{t("booking.transferNote")}</p>
      <SearchButton onClick={() => {
        if (!onSearch()) return;
        if (!from.trim() || !to.trim()) { showToast.error(t("booking.fillAllFields")); return; }
        const url = generateTransferBookingUrl({ from, to, locale: i18n.language });
        if (!openUrl(url)) showToast.error(t("booking.urlError"));
      }}>
        <Search size={18} /> {t("booking.orderTransfer")}
      </SearchButton>
    </div>
  );
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function Field({ icon, label, children, wide }: {
  icon: React.ReactNode;
  label: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <div className={cn(styles.field, wide && styles.fieldWide)}>
      <label className={styles.fieldLabel}>{icon}{label}</label>
      {children}
    </div>
  );
}

function SearchButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button className={styles.searchBtn} onClick={onClick}>
      {children}
    </button>
  );
}
