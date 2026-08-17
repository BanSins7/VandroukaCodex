"use client";

import { CheckCircle2, Clock3, MapPinned, RefreshCw, Route, ShieldAlert, WalletCards } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { showToast } from "@/lib/toast";
import {
  saveParticipantTravelPlan,
  verifyParticipantTravelPlace,
} from "@/hooks/useTripWorkspaceSections";
import type { RouteStop } from "@/types/tripRoute";
import type {
  ParticipantTransportMode,
  ParticipantTransportSnapshot,
  VerifiedTravelPlace,
} from "@/types/participantTransport";
import styles from "./ParticipantTransportPanel.module.scss";

const MODES: ParticipantTransportMode[] = ["car", "bus", "train", "transit", "walking", "flight"];
const CURRENCIES = ["BYN", "EUR", "USD", "RUB"] as const;

function localDateTime(value: string | undefined, fallback: string): string {
  const source = value || fallback;
  const date = new Date(source);
  if (!Number.isFinite(date.getTime())) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function defaultDateTime(date: string | undefined, hour: string, fallbackOffsetDays: number): string {
  if (date) return `${date.slice(0, 10)}T${hour}`;
  const fallback = new Date(Date.now() + fallbackOffsetDays * 86_400_000);
  fallback.setHours(Number(hour.slice(0, 2)), Number(hour.slice(3, 5)), 0, 0);
  return localDateTime(undefined, fallback.toISOString());
}

function formatDuration(minutes: number | null, locale: string): string | null {
  if (minutes == null || !Number.isFinite(minutes)) return null;
  const totalMinutes = Math.max(1, Math.round(minutes));
  const hours = Math.floor(totalMinutes / 60);
  const rest = totalMinutes % 60;
  if (hours > 0 && rest === 0) return locale.startsWith("ru") ? `${hours} ч` : `${hours} h`;
  if (hours > 0) return locale.startsWith("ru") ? `${hours} ч ${rest} мин` : `${hours} h ${rest} min`;
  return locale.startsWith("ru") ? `${rest} мин` : `${rest} min`;
}

function sumLegMetric(
  legs: ParticipantTransportSnapshot["plans"][number]["legs"],
  direction: "outbound" | "return",
  field: "durationMinutes" | "distanceKm"
): number | null {
  const selected = legs.filter((leg) => leg.direction === direction);
  if (selected.length === 0) return null;
  const values = selected.map((leg) => leg[field]);
  if (values.some((value) => value == null || !Number.isFinite(value))) return null;
  return values.reduce((sum, value) => sum + Number(value), 0);
}

function estimatedArrival(iso: string | undefined, durationMinutes: number | null, locale: string): string | null {
  if (!iso || durationMinutes == null || !Number.isFinite(durationMinutes)) return null;
  const departure = new Date(iso);
  if (!Number.isFinite(departure.getTime())) return null;
  const arrival = new Date(departure.getTime() + durationMinutes * 60_000);
  return new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short" }).format(arrival);
}

type Props = {
  tripId: string;
  snapshot: ParticipantTransportSnapshot | null;
  currentUserId: string | null;
  actorRole: "organizer" | "member" | "curator";
  groupStatus: "active" | "closed" | "archived";
  routeStops: RouteStop[];
  tripStartDate?: string;
  tripEndDate?: string;
  onSnapshot: (snapshot: ParticipantTransportSnapshot) => void;
};

export function ParticipantTransportPanel({
  tripId,
  snapshot,
  currentUserId,
  actorRole,
  groupStatus,
  routeStops,
  tripStartDate,
  tripEndDate,
  onSnapshot,
}: Props) {
  const { t, i18n } = useTranslation();
  const [selectedMembershipId, setSelectedMembershipId] = useState("");
  const [originQuery, setOriginQuery] = useState("");
  const [destinationQuery, setDestinationQuery] = useState("");
  const [returnQuery, setReturnQuery] = useState("");
  const [transitText, setTransitText] = useState("");
  const [outboundAt, setOutboundAt] = useState("");
  const [returnAt, setReturnAt] = useState("");
  const [mode, setMode] = useState<ParticipantTransportMode>("car");
  const [currency, setCurrency] = useState<(typeof CURRENCIES)[number]>("BYN");
  const [estimatedCost, setEstimatedCost] = useState("");
  const [verifiedOrigin, setVerifiedOrigin] = useState<VerifiedTravelPlace | null>(null);
  const [verifiedDestination, setVerifiedDestination] = useState<VerifiedTravelPlace | null>(null);
  const [verifyingField, setVerifyingField] = useState<"origin" | "destination" | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const destinationSuggestions = useMemo(() => {
    const seen = new Set<string>();
    const values: string[] = [];
    for (const stop of routeStops) {
      const candidate = stop.city?.trim() || (stop.type === "attraction" ? stop.name.trim() : "");
      if (!candidate || seen.has(candidate.toLocaleLowerCase())) continue;
      seen.add(candidate.toLocaleLowerCase());
      values.push(candidate);
    }
    return values.slice(0, 12);
  }, [routeStops]);

  const selectedPlan = snapshot?.plans.find((plan) => plan.membershipId === selectedMembershipId) ?? null;
  const selectedParticipant = snapshot?.participants.find((participant) => participant.membershipId === selectedMembershipId) ?? null;
  const canEditTarget = groupStatus === "active" && actorRole !== "curator" && Boolean(
    selectedParticipant && (actorRole === "organizer" || selectedParticipant.userId === currentUserId)
  );

  useEffect(() => {
    if (!snapshot?.participants.length) return;
    if (snapshot.participants.some((participant) => participant.membershipId === selectedMembershipId)) return;
    const own = snapshot.participants.find((participant) => participant.userId === currentUserId);
    setSelectedMembershipId((own ?? snapshot.participants[0])!.membershipId);
  }, [currentUserId, selectedMembershipId, snapshot]);

  useEffect(() => {
    const plan = snapshot?.plans.find((candidate) => candidate.membershipId === selectedMembershipId);
    setOriginQuery(plan?.origin.label ?? "");
    setDestinationQuery(plan?.destination.label ?? destinationSuggestions[0] ?? "");
    setReturnQuery(plan?.returnPlace.label ?? "");
    setTransitText(plan?.transit.map((place) => place.label).join("; ") ?? "");
    setOutboundAt(localDateTime(plan?.outboundAt, `${tripStartDate ?? ""}T08:00`));
    setReturnAt(localDateTime(plan?.returnAt, `${tripEndDate ?? ""}T18:00`));
    if (!plan) {
      setOutboundAt(defaultDateTime(tripStartDate, "08:00", 1));
      setReturnAt(defaultDateTime(tripEndDate, "18:00", 7));
    }
    setMode(plan?.mode ?? "car");
    setCurrency(plan?.currency ?? "BYN");
    setEstimatedCost(plan?.estimatedCost == null ? "" : String(plan.estimatedCost));
    setVerifiedOrigin(plan?.origin ?? null);
    setVerifiedDestination(plan?.destination ?? null);
    setError("");
  }, [destinationSuggestions, selectedMembershipId, snapshot, tripEndDate, tripStartDate]);

  const verifyPlace = async (field: "origin" | "destination") => {
    setError("");
    const query = field === "origin" ? originQuery.trim() : destinationQuery.trim();
    if (!query) {
      setError(field === "origin" ? t("participantTransport.errors.originRequired") : t("participantTransport.errors.destination"));
      return;
    }
    if (field === "origin") setVerifiedOrigin(null);
    else setVerifiedDestination(null);
    setVerifyingField(field);
    try {
      const result = await verifyParticipantTravelPlace(tripId, query);
      if (field === "origin") {
        setVerifiedOrigin(result.place);
        setOriginQuery(result.place.label);
      } else {
        setVerifiedDestination(result.place);
        setDestinationQuery(result.place.label);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("participantTransport.errors.verify"));
    } finally {
      setVerifyingField(null);
    }
  };

  const handleSave = async (confirm: boolean) => {
    setError("");
    if (!selectedParticipant || !canEditTarget) return;
    if (!verifiedOrigin || verifiedOrigin.label !== originQuery.trim()) {
      setError(t("participantTransport.errors.verifyOrigin"));
      return;
    }
    if (!verifiedDestination || verifiedDestination.label !== destinationQuery.trim()) {
      setError(t("participantTransport.errors.verifyDestination"));
      return;
    }
    const outboundDate = new Date(outboundAt);
    const returnDate = new Date(returnAt);
    if (!Number.isFinite(outboundDate.getTime()) || !Number.isFinite(returnDate.getTime()) || returnDate <= outboundDate) {
      setError(t("participantTransport.errors.dates"));
      return;
    }
    const parsedCost = estimatedCost.trim() ? Number(estimatedCost.replace(",", ".")) : null;
    if (parsedCost != null && (!Number.isFinite(parsedCost) || parsedCost < 0)) {
      setError(t("participantTransport.errors.cost"));
      return;
    }
    setSaving(true);
    try {
      const result = await saveParticipantTravelPlan(tripId, selectedParticipant.membershipId, {
        revision: selectedPlan?.revision ?? 0,
        originQuery: originQuery.trim(),
        destinationQuery: destinationQuery.trim(),
        returnQuery: returnQuery.trim() || originQuery.trim(),
        transitQueries: transitText.split(";").map((value) => value.trim()).filter(Boolean).slice(0, 3),
        outboundAt: outboundDate.toISOString(),
        returnAt: returnDate.toISOString(),
        mode,
        currency,
        estimatedCost: parsedCost,
        confirm,
      });
      onSnapshot(result.snapshot);
      showToast.success(confirm ? t("participantTransport.confirmed") : t("participantTransport.saved"));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("participantTransport.errors.save"));
    } finally {
      setSaving(false);
    }
  };

  if (!snapshot?.participants.length) return null;
  const flightVisible = mode === "flight" || (verifiedOrigin?.countryCode != null && verifiedOrigin.countryCode !== "BY");
  const updatedLabel = selectedPlan?.providerFetchedAt
    ? new Intl.DateTimeFormat(i18n.language, { dateStyle: "short", timeStyle: "short" }).format(new Date(selectedPlan.providerFetchedAt))
    : null;
  const durationLabel = formatDuration(selectedPlan?.estimatedDurationMinutes ?? null, i18n.language);
  const outboundDuration = selectedPlan ? sumLegMetric(selectedPlan.legs, "outbound", "durationMinutes") : null;
  const outboundDistance = selectedPlan ? sumLegMetric(selectedPlan.legs, "outbound", "distanceKm") : null;
  const returnDuration = selectedPlan ? sumLegMetric(selectedPlan.legs, "return", "durationMinutes") : null;
  const returnDistance = selectedPlan ? sumLegMetric(selectedPlan.legs, "return", "distanceKm") : null;
  const outboundArrival = estimatedArrival(selectedPlan?.outboundAt, outboundDuration, i18n.language);
  const returnArrival = estimatedArrival(selectedPlan?.returnAt, returnDuration, i18n.language);

  return (
    <details className={styles.panel} open>
      <summary className={styles.summary}>
        <span className={styles.summaryIcon}><MapPinned size={18} aria-hidden /></span>
        <span>
          <strong>{t("participantTransport.title")}</strong>
          <small>{t("participantTransport.subtitle")}</small>
        </span>
      </summary>

      <div className={styles.content}>
        <div className={styles.participants} role="tablist" aria-label={t("participantTransport.participants")}>
          {snapshot.participants.map((participant) => {
            const plan = snapshot.plans.find((candidate) => candidate.membershipId === participant.membershipId);
            return (
              <button
                key={participant.membershipId}
                type="button"
                role="tab"
                aria-selected={selectedMembershipId === participant.membershipId}
                className={selectedMembershipId === participant.membershipId ? styles.participantActive : undefined}
                onClick={() => setSelectedMembershipId(participant.membershipId)}
              >
                <span>{participant.name}</span>
                <small>{plan ? t(`participantTransport.status.${plan.status}`) : t("participantTransport.noPlan")}</small>
              </button>
            );
          })}
        </div>

        {selectedParticipant && (
          <div className={styles.form} aria-label={t("participantTransport.formLabel", { name: selectedParticipant.name })}>
            <label className={styles.originField}>
              <span>{t("participantTransport.origin")}</span>
              <span className={styles.inlineControl}>
                <input
                  value={originQuery}
                  disabled={!canEditTarget}
                  onChange={(event) => { setOriginQuery(event.target.value); setVerifiedOrigin(null); }}
                  placeholder={t("participantTransport.originPlaceholder")}
                />
                {canEditTarget && (
                  <button type="button" onClick={() => void verifyPlace("origin")} disabled={verifyingField != null}>
                    {verifyingField === "origin" ? <RefreshCw size={14} className={styles.spin} /> : <CheckCircle2 size={14} />}
                    {t("participantTransport.verify")}
                  </button>
                )}
              </span>
              {verifiedOrigin && <small className={styles.verified}><CheckCircle2 size={12} />{verifiedOrigin.city}{verifiedOrigin.country ? `, ${verifiedOrigin.country}` : ""}</small>}
            </label>

            <label className={styles.originField}>
              <span>{t("participantTransport.destination")}</span>
              <span className={styles.inlineControl}>
                <input
                  list={`participant-destinations-${tripId}`}
                  value={destinationQuery}
                  disabled={!canEditTarget}
                  onChange={(event) => { setDestinationQuery(event.target.value); setVerifiedDestination(null); }}
                  placeholder={t("participantTransport.destinationPlaceholder")}
                />
                <datalist id={`participant-destinations-${tripId}`}>
                  {destinationSuggestions.map((value) => <option key={value} value={value} />)}
                </datalist>
                {canEditTarget && (
                  <button type="button" onClick={() => void verifyPlace("destination")} disabled={verifyingField != null}>
                    {verifyingField === "destination" ? <RefreshCw size={14} className={styles.spin} /> : <CheckCircle2 size={14} />}
                    {t("participantTransport.verify")}
                  </button>
                )}
              </span>
              {verifiedDestination && <small className={styles.verified}><CheckCircle2 size={12} />{verifiedDestination.city}{verifiedDestination.country ? `, ${verifiedDestination.country}` : ""}</small>}
            </label>

            <label>
              <span>{t("participantTransport.returnPlace")}</span>
              <input value={returnQuery} disabled={!canEditTarget} onChange={(event) => setReturnQuery(event.target.value)} placeholder={originQuery || t("participantTransport.returnPlaceholder")} />
            </label>

            <label>
              <span>{t("participantTransport.transit")}</span>
              <input value={transitText} disabled={!canEditTarget} onChange={(event) => setTransitText(event.target.value)} placeholder={t("participantTransport.transitPlaceholder")} />
            </label>

            <label>
              <span>{t("participantTransport.outboundAt")}</span>
              <input type="datetime-local" value={outboundAt} disabled={!canEditTarget} onChange={(event) => setOutboundAt(event.target.value)} />
            </label>

            <label>
              <span>{t("participantTransport.returnAt")}</span>
              <input type="datetime-local" value={returnAt} disabled={!canEditTarget} onChange={(event) => setReturnAt(event.target.value)} />
            </label>

            <label>
              <span>{t("participantTransport.mode")}</span>
              <select value={mode} disabled={!canEditTarget} onChange={(event) => setMode(event.target.value as ParticipantTransportMode)}>
                {MODES.filter((value) => value !== "flight" || flightVisible).map((value) => (
                  <option key={value} value={value}>{t(`participantTransport.modes.${value}`)}</option>
                ))}
              </select>
              {!flightVisible && <small>{t("participantTransport.flightCrossBorder")}</small>}
            </label>

            <label>
              <span>{t("participantTransport.cost")}</span>
              <span className={styles.costControl}>
                <input inputMode="decimal" value={estimatedCost} disabled={!canEditTarget} onChange={(event) => setEstimatedCost(event.target.value)} placeholder="0" />
                <select value={currency} disabled={!canEditTarget} onChange={(event) => setCurrency(event.target.value as (typeof CURRENCIES)[number])}>
                  {CURRENCIES.map((value) => <option key={value} value={value}>{value}</option>)}
                </select>
              </span>
              <small>{t("participantTransport.costHelp")}</small>
            </label>

            <div className={styles.evidence} aria-live="polite">
              {selectedPlan ? (
                <>
                  <span data-status={selectedPlan.status}>{t(`participantTransport.status.${selectedPlan.status}`)}</span>
                  <small><Clock3 size={12} />{durationLabel ? `${t("participantTransport.outboundEstimate")}: ≈ ${durationLabel}` : t("participantTransport.noProviderTime")}</small>
                  <small><Route size={12} />{outboundDistance != null ? `${selectedPlan.origin.city} → ${selectedPlan.destination.city} · ≈ ${Math.round(outboundDistance)} ${t("participantTransport.km")}` : t("participantTransport.textRouteOnly")}</small>
                  {outboundArrival && <small><Clock3 size={12} />{t("participantTransport.estimatedArrival")}: {outboundArrival}</small>}
                  {returnDuration != null && (
                    <small><Route size={12} />{t("participantTransport.returnEstimate")}: ≈ {formatDuration(returnDuration, i18n.language)}{returnDistance != null ? ` · ≈ ${Math.round(returnDistance)} ${t("participantTransport.km")}` : ""}</small>
                  )}
                  {returnArrival && <small><Clock3 size={12} />{t("participantTransport.estimatedReturnArrival")}: {returnArrival}</small>}
                  <small><WalletCards size={12} />{selectedPlan.estimatedCost != null ? `${selectedPlan.estimatedCost} ${selectedPlan.currency}` : t("participantTransport.costNotSet")}</small>
                  <small>{t("participantTransport.localEstimate")}{updatedLabel ? ` · ${updatedLabel}` : ""}</small>
                </>
              ) : <small>{t("participantTransport.noPlanHelp")}</small>}
            </div>

            {error && <p className={styles.error} role="alert"><ShieldAlert size={15} />{error}</p>}
            {!canEditTarget && <p className={styles.readOnly}>{groupStatus === "active" ? t("participantTransport.readOnly") : t("participantTransport.groupReadOnly")}</p>}
            {canEditTarget && (
              <div className={styles.actions}>
                <button type="button" className={styles.secondary} disabled={saving} onClick={() => void handleSave(false)}>{t("participantTransport.saveDraft")}</button>
                <button type="button" className={styles.primary} disabled={saving} onClick={() => void handleSave(true)}>{saving ? t("participantTransport.saving") : t("participantTransport.confirm")}</button>
              </div>
            )}
          </div>
        )}
      </div>
    </details>
  );
}
