"use client";

import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Plane, Hotel, Car, Check, Loader2, Send } from "lucide-react";
import { cn } from "../lib/utils";
import { api } from "../lib/apiClient";
import { showToast } from "../lib/toast";
import { Modal } from "./ui/Modal";
import styles from "./EscortRequestForm.module.scss";
import { toDateInputValue } from "../lib/dateUtils";

type Subtype = "flight" | "hotel" | "transfer";
const TODAY = toDateInputValue(new Date());

interface ContactData {
  name: string;
  email: string;
  phone: string;
}

interface FlightData {
  fromCity: string;
  toCity: string;
  departDate: string;
  returnDate: string;
  passengers: string;
  preferences: string;
}

interface HotelData {
  city: string;
  checkIn: string;
  checkOut: string;
  guests: string;
  rooms: string;
  preferences: string;
}

interface TransferData {
  transferDate: string;
  pickup: string;
  destination: string;
  passengerCount: string;
  preferences: string;
}

interface Props {
  tripId: string | null;
  onClose: () => void;
}

export function EscortRequestForm({ tripId, onClose }: Props) {
  const { t } = useTranslation();
  const [subtype, setSubtype] = useState<Subtype>("flight");
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  const [contact, setContact] = useState<ContactData>({ name: "", email: "", phone: "" });
  const [flight, setFlight] = useState<FlightData>({ fromCity: "Минск", toCity: "", departDate: "", returnDate: "", passengers: "1", preferences: "" });
  const [hotel, setHotel] = useState<HotelData>({ city: "", checkIn: "", checkOut: "", guests: "2", rooms: "1", preferences: "" });
  const [transfer, setTransfer] = useState<TransferData>({ transferDate: "", pickup: "", destination: "", passengerCount: "1", preferences: "" });

  const tabs: { id: Subtype; icon: React.ReactNode; label: string }[] = [
    { id: "flight", icon: <Plane size={16} />, label: t("escort.subtype.flight", "Авиабилеты") },
    { id: "hotel", icon: <Hotel size={16} />, label: t("escort.subtype.hotel", "Отель") },
    { id: "transfer", icon: <Car size={16} />, label: t("escort.subtype.transfer", "Трансфер") },
  ];

  const handleSubmit = async () => {
    if (!contact.name.trim()) { showToast.error(t("escort.fieldRequired", "Укажите ваше имя")); return; }
    if (!contact.email.trim() || !contact.email.includes("@")) { showToast.error(t("escort.emailRequired", "Укажите корректный email")); return; }
    if (subtype === "flight" && flight.departDate && flight.returnDate && flight.returnDate < flight.departDate) {
      showToast.error(t("booking.invalidDateRange", "Дата возвращения не может быть раньше даты отправления"));
      return;
    }
    if (subtype === "hotel" && hotel.checkIn && hotel.checkOut && hotel.checkOut < hotel.checkIn) {
      showToast.error(t("booking.invalidHotelDateRange", "Дата выезда не может быть раньше даты заезда"));
      return;
    }

    const formFields: Record<string, string> = subtype === "flight" ? { ...flight } : subtype === "hotel" ? { ...hotel } : { ...transfer };

    setLoading(true);
    try {
      await api.post("/escort-requests", {
        subtype,
        tripId: tripId || null,
        contact,
        comment: formFields.preferences || undefined,
        ...formFields,
      });
      setSuccess(true);
    } catch {
      showToast.error(t("escort.error", "Не удалось отправить заявку. Попробуйте снова."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={t("escort.formTitle", "Заявка на сопровождение")}
      subtitle={t("escort.formSubtitle", "Менеджер свяжется с вами в течение 24 часов")}
      size="md"
    >
      {success ? (
        <div className={styles.success}>
          <div className={styles.successIcon}><Check size={28} /></div>
          <h3 className={styles.successTitle}>{t("escort.success", "Заявка отправлена!")}</h3>
          <p className={styles.successDesc}>{t("escort.successDesc", "Наш менеджер свяжется с вами в течение 24 часов по указанному email или телефону.")}</p>
          <button className={styles.successClose} onClick={onClose}>{t("common.close", "Закрыть")}</button>
        </div>
      ) : (
        <div className={styles.form}>
          {/* Subtype tabs */}
          <div className={styles.tabs}>
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={cn(styles.tab, subtype === tab.id && styles.tabActive)}
                onClick={() => setSubtype(tab.id)}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            ))}
          </div>

          {/* Subtype-specific fields */}
          {subtype === "flight" && (
            <div className={styles.grid}>
              <Field label={t("booking.from", "Откуда")}>
                <input className={styles.input} value={flight.fromCity} onChange={e => setFlight(p => ({ ...p, fromCity: e.target.value }))} placeholder="Минск" />
              </Field>
              <Field label={t("booking.to", "Куда")}>
                <input className={styles.input} value={flight.toCity} onChange={e => setFlight(p => ({ ...p, toCity: e.target.value }))} placeholder="Берлин" />
              </Field>
              <Field label={t("booking.date", "Дата вылета")}>
                <input
                  className={styles.input}
                  type="date"
                  min={TODAY}
                  value={flight.departDate}
                  onChange={(e) => setFlight((previous) => ({
                    ...previous,
                    departDate: e.target.value,
                    returnDate: previous.returnDate && previous.returnDate < e.target.value ? "" : previous.returnDate,
                  }))}
                />
              </Field>
              <Field label={t("booking.returnDate", "Обратно")}>
                <input className={styles.input} type="date" min={flight.departDate || TODAY} value={flight.returnDate} onChange={e => setFlight(p => ({ ...p, returnDate: e.target.value }))} />
              </Field>
              <Field label={t("booking.passengers", "Пассажиры")}>
                <input className={styles.input} type="number" min="1" max="20" value={flight.passengers} onChange={e => setFlight(p => ({ ...p, passengers: e.target.value }))} />
              </Field>
              <Field label={t("escort.preferences", "Пожелания")} wide>
                <textarea className={styles.textarea} value={flight.preferences} onChange={e => setFlight(p => ({ ...p, preferences: e.target.value }))} placeholder={t("escort.preferencesHint", "Класс, багаж, прочие пожелания...")} rows={2} />
              </Field>
            </div>
          )}

          {subtype === "hotel" && (
            <div className={styles.grid}>
              <Field label={t("booking.city", "Город")} wide>
                <input className={styles.input} value={hotel.city} onChange={e => setHotel(p => ({ ...p, city: e.target.value }))} placeholder="Варшава" />
              </Field>
              <Field label={t("booking.checkIn", "Заезд")}>
                <input
                  className={styles.input}
                  type="date"
                  min={TODAY}
                  value={hotel.checkIn}
                  onChange={(e) => setHotel((previous) => ({
                    ...previous,
                    checkIn: e.target.value,
                    checkOut: previous.checkOut && previous.checkOut < e.target.value ? "" : previous.checkOut,
                  }))}
                />
              </Field>
              <Field label={t("booking.checkOut", "Выезд")}>
                <input className={styles.input} type="date" value={hotel.checkOut} min={hotel.checkIn || TODAY} onChange={e => setHotel(p => ({ ...p, checkOut: e.target.value }))} />
              </Field>
              <Field label={t("booking.guests", "Гостей")}>
                <input className={styles.input} type="number" min="1" max="20" value={hotel.guests} onChange={e => setHotel(p => ({ ...p, guests: e.target.value }))} />
              </Field>
              <Field label={t("booking.rooms", "Номеров")}>
                <input className={styles.input} type="number" min="1" max="10" value={hotel.rooms} onChange={e => setHotel(p => ({ ...p, rooms: e.target.value }))} />
              </Field>
              <Field label={t("escort.preferences", "Пожелания")} wide>
                <textarea className={styles.textarea} value={hotel.preferences} onChange={e => setHotel(p => ({ ...p, preferences: e.target.value }))} placeholder={t("escort.hotelHint", "Звёздность, район, завтрак...")} rows={2} />
              </Field>
            </div>
          )}

          {subtype === "transfer" && (
            <div className={styles.grid}>
              <Field label={t("escort.transferDate", "Дата")}>
                <input className={styles.input} type="date" min={TODAY} value={transfer.transferDate} onChange={e => setTransfer(p => ({ ...p, transferDate: e.target.value }))} />
              </Field>
              <Field label={t("escort.passengerCount", "Пассажиры")}>
                <input className={styles.input} type="number" min="1" max="20" value={transfer.passengerCount} onChange={e => setTransfer(p => ({ ...p, passengerCount: e.target.value }))} />
              </Field>
              <Field label={t("escort.pickup", "Откуда")} wide>
                <input className={styles.input} value={transfer.pickup} onChange={e => setTransfer(p => ({ ...p, pickup: e.target.value }))} placeholder={t("escort.pickupHint", "Аэропорт, адрес...")} />
              </Field>
              <Field label={t("escort.destination", "Куда")} wide>
                <input className={styles.input} value={transfer.destination} onChange={e => setTransfer(p => ({ ...p, destination: e.target.value }))} placeholder={t("escort.destinationHint", "Отель, адрес...")} />
              </Field>
              <Field label={t("escort.preferences", "Пожелания")} wide>
                <textarea className={styles.textarea} value={transfer.preferences} onChange={e => setTransfer(p => ({ ...p, preferences: e.target.value }))} placeholder={t("escort.transferHint", "Тип авто, пожелания...")} rows={2} />
              </Field>
            </div>
          )}

          {/* Divider */}
          <div className={styles.divider}>{t("escort.contactSection", "Контактные данные")}</div>

          {/* Contact */}
          <div className={styles.grid}>
            <Field label={t("escort.contact.name", "Ваше имя")} wide>
              <input className={styles.input} value={contact.name} onChange={e => setContact(p => ({ ...p, name: e.target.value }))} placeholder={t("escort.namePlaceholder", "Как к вам обращаться")} />
            </Field>
            <Field label={t("escort.contact.email", "Email")}>
              <input className={styles.input} type="email" value={contact.email} onChange={e => setContact(p => ({ ...p, email: e.target.value }))} placeholder="you@example.com" />
            </Field>
            <Field label={t("escort.contact.phone", "Телефон / Telegram")}>
              <input className={styles.input} value={contact.phone} onChange={e => setContact(p => ({ ...p, phone: e.target.value }))} placeholder="+375 XX XXX XX XX" />
            </Field>
          </div>

          <button
            type="button"
            className={styles.submitBtn}
            onClick={handleSubmit}
            disabled={loading}
          >
            {loading ? <Loader2 size={16} className={styles.spin} /> : <Send size={16} />}
            {loading ? t("escort.sending", "Отправка...") : t("escort.submit", "Отправить заявку")}
          </button>
        </div>
      )}
    </Modal>
  );
}

function Field({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={cn(styles.field, wide && styles.fieldWide)}>
      <label className={styles.label}>{label}</label>
      {children}
    </div>
  );
}
