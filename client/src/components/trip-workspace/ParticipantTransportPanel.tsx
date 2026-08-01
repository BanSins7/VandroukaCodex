"use client";

import { CheckCircle2, Clock3, MapPinned, RefreshCw, Route, ShieldAlert } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { showToast } from "@/lib/toast";
import { isCoordInBelarus } from "@/lib/coordinates";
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
  const [returnQuery, setReturnQuery] = useState("");
  const [transitText, setTransitText] = useState("");
  const [destinationStopId, setDestinationStopId] = useState("");
  const [outboundAt, setOutboundAt] = useState("");
  const [returnAt, setReturnAt] = useState("");
  const [mode, setMode] = useState<ParticipantTransportMode>("car");
  const [verifiedOrigin, setVerifiedOrigin] = useState<VerifiedTravelPlace | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const validStops = useMemo(
    () => routeStops.filter((stop) =>
      stop.type === "attraction" &&
      Number.isFinite(stop.coordinates[0]) &&
      Number.isFinite(stop.coordinates[1]) &&
      isCoordInBelarus(stop.coordinates[0], stop.coordinates[1])
    ),
    [routeStops]
  );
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
    setReturnQuery(plan?.returnPlace.label ?? "");
    setTransitText(plan?.transit.map((place) => place.label).join("; ") ?? "");
    setDestinationStopId(plan?.destination.sourceId ?? validStops[0]?.id ?? "");
    setOutboundAt(localDateTime(plan?.outboundAt, `${tripStartDate ?? ""}T08:00`));
    setReturnAt(localDateTime(plan?.returnAt, `${tripEndDate ?? ""}T18:00`));
    if (!plan) {
      setOutboundAt(defaultDateTime(tripStartDate, "08:00", 1));
      setReturnAt(defaultDateTime(tripEndDate, "18:00", 7));
    }
    setMode(plan?.mode ?? "car");
    setVerifiedOrigin(plan?.origin ?? null);
    setError("");
  }, [selectedMembershipId, snapshot, tripEndDate, tripStartDate, validStops]);

  const handleVerify = async () => {
    setError("");
    setVerifiedOrigin(null);
    if (!originQuery.trim()) {
      setError(t("participantTransport.errors.originRequired"));
      return;
    }
    setVerifying(true);
    try {
      const result = await verifyParticipantTravelPlace(tripId, originQuery.trim());
      setVerifiedOrigin(result.place);
      setOriginQuery(result.place.label);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("participantTransport.errors.verify"));
    } finally {
      setVerifying(false);
    }
  };

  const handleSave = async (confirm: boolean) => {
    setError("");
    if (!selectedParticipant || !canEditTarget) return;
    if (!verifiedOrigin || verifiedOrigin.label !== originQuery.trim()) {
      setError(t("participantTransport.errors.verifyOrigin"));
      return;
    }
    if (!destinationStopId) {
      setError(t("participantTransport.errors.destination"));
      return;
    }
    const outboundDate = new Date(outboundAt);
    const returnDate = new Date(returnAt);
    if (!Number.isFinite(outboundDate.getTime()) || !Number.isFinite(returnDate.getTime()) || returnDate <= outboundDate) {
      setError(t("participantTransport.errors.dates"));
      return;
    }
    setSaving(true);
    try {
      const result = await saveParticipantTravelPlan(tripId, selectedParticipant.membershipId, {
        revision: selectedPlan?.revision ?? 0,
        originQuery: originQuery.trim(),
        returnQuery: returnQuery.trim() || originQuery.trim(),
        transitQueries: transitText.split(";").map((value) => value.trim()).filter(Boolean).slice(0, 3),
        destinationStopId,
        outboundAt: outboundDate.toISOString(),
        returnAt: returnDate.toISOString(),
        mode,
        currency: "BYN",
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
                  onChange={(event) => {
                    setOriginQuery(event.target.value);
                    setVerifiedOrigin(null);
                  }}
                  placeholder={t("participantTransport.originPlaceholder")}
                />
                {canEditTarget && (
                  <button type="button" onClick={handleVerify} disabled={verifying}>
                    {verifying ? <RefreshCw size={14} className={styles.spin} /> : <CheckCircle2 size={14} />}
                    {t("participantTransport.verify")}
                  </button>
                )}
              </span>
              {verifiedOrigin && (
                <small className={styles.verified}>
                  <CheckCircle2 size={12} />
                  {verifiedOrigin.city}{verifiedOrigin.country ? `, ${verifiedOrigin.country}` : ""}
                </small>
              )}
            </label>

            <label>
              <span>{t("participantTransport.destination")}</span>
              <select value={destinationStopId} disabled={!canEditTarget} onChange={(event) => setDestinationStopId(event.target.value)}>
                <option value="">{t("participantTransport.chooseDestination")}</option>
                {validStops.map((stop) => <option key={stop.id} value={stop.id}>{stop.name}</option>)}
              </select>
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

            <div className={styles.evidence} aria-live="polite">
              {selectedPlan ? (
                <>
                  <span data-status={selectedPlan.status}>{t(`participantTransport.status.${selectedPlan.status}`)}</span>
                  <small><Clock3 size={12} />{updatedLabel ? t("participantTransport.updated", { date: updatedLabel }) : t("participantTransport.noProviderTime")}</small>
                  <small><Route size={12} />{selectedPlan.estimatedDistanceKm != null ? t("participantTransport.distance", { value: selectedPlan.estimatedDistanceKm }) : t("participantTransport.textRouteOnly")}</small>
                </>
              ) : <small>{t("participantTransport.noPlanHelp")}</small>}
            </div>

            {error && <p className={styles.error} role="alert"><ShieldAlert size={15} />{error}</p>}
            {!canEditTarget && (
              <p className={styles.readOnly}>{groupStatus === "active" ? t("participantTransport.readOnly") : t("participantTransport.groupReadOnly")}</p>
            )}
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
