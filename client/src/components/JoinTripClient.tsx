"use client";

import { useEffect, useState, Suspense } from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { useTranslation } from "react-i18next";
import { Users, CheckCircle, AlertCircle, Loader, CalendarDays } from "lucide-react";
import { Button } from "./ui/Button";
import { AuthExperienceShell, authPageStyles } from "@/components/auth/AuthPageShell";
import { api, ApiError } from "@/lib/apiClient";
import { useAuthStore } from "@/store/authStore";
import { useTripsStore } from "@/store/tripsStore";
import { DEFAULT_LOCALE, getLocaleFromPath, withLocale } from "@/i18n/locales";
import { needsProfileSetup } from "@/lib/postAuthRedirect";
import { groupLifecycleCopy } from "@/lib/groupLifecycleCopy";
import type { TripBillingAccess } from "@/types/billing";

type State = "loading" | "ready" | "submitting" | "success" | "declined" | "error";

type InvitePreview = {
  status: "pending" | "accepted" | "declined" | "revoked" | "expired";
  addressed: boolean;
  trip: {
    id: string;
    name: string;
    startDate: string | null;
    endDate: string | null;
    participants: number;
  };
};

function JoinTripInner() {
  const { t } = useTranslation();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const locale = getLocaleFromPath(pathname) ?? DEFAULT_LOCALE;
  const copy = groupLifecycleCopy(locale);
  const token = searchParams.get("token") ?? "";
  const joinPath = withLocale(token ? `/join?token=${encodeURIComponent(token)}` : "/join", locale);
  const authRedirect = withLocale(`/auth?redirect=${encodeURIComponent(joinPath)}`, locale);
  const { isAuthenticated, isGuest, user } = useAuthStore();
  const fetchTrips = useTripsStore((s) => s.fetchTrips);
  const setActiveTrip = useTripsStore((s) => s.setActiveTrip);

  const [state, setState] = useState<State>("loading");
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (!token) {
      setState("error");
      setErrorMsg(t("join.tokenMissing"));
      return;
    }
    const controller = new AbortController();
    setState("loading");
    api.get<InvitePreview>(`/trips/invites/${encodeURIComponent(token)}`, {
      skipAuth: true,
      signal: controller.signal,
    }).then((data) => {
      setPreview(data);
      if (data.status !== "pending") {
        setState("error");
        setErrorMsg(t("join.inviteInvalidOrExpired"));
        return;
      }
      setState("ready");
    }).catch((error) => {
      if (controller.signal.aborted) return;
      setState("error");
      setErrorMsg(error instanceof ApiError ? error.message : t("join.joinError"));
    });
    return () => controller.abort();
  }, [t, token]);

  const ensureAuthenticated = (): boolean => {
    if (!isAuthenticated || isGuest) {
      router.push(authRedirect);
      return false;
    }
    if (needsProfileSetup(user)) {
      router.push(withLocale(`/register?redirect=${encodeURIComponent(joinPath)}`, locale));
      return false;
    }
    return true;
  };

  const accept = async () => {
    if (!ensureAuthenticated()) return;
    setState("submitting");
    try {
      const data = await api.post<{ tripId: string }>(
        `/trips/invites/${encodeURIComponent(token)}/accept`,
        {}
      );
      await fetchTrips();
      setActiveTrip(data.tripId);
      setState("success");

      const access = await api.get<TripBillingAccess>(`/billing/access/${encodeURIComponent(data.tripId)}`);
      if (access.paymentRequired) {
        router.replace(withLocale(`/dashboard/profile/billing?tripId=${encodeURIComponent(data.tripId)}&reason=group_invite`, locale));
        return;
      }
      router.replace(withLocale(`/dashboard/trip/${data.tripId}`, locale));
    } catch (error) {
      setErrorMsg(error instanceof ApiError ? error.message : t("join.joinError"));
      setState("error");
    }
  };

  const decline = async () => {
    if (!ensureAuthenticated()) return;
    setState("submitting");
    try {
      await api.post(`/trips/invites/${encodeURIComponent(token)}/decline`, {});
      setState("declined");
    } catch (error) {
      setErrorMsg(error instanceof ApiError ? error.message : t("join.joinError"));
      setState("error");
    }
  };

  const summary = preview?.trip;

  return (
    <AuthExperienceShell hideAlesyaFab>
      {(state === "loading" || state === "submitting") && (
        <div className={authPageStyles.centered}>
          <Loader size={48} className={authPageStyles.icon} style={{ animation: "spin 1s linear infinite" }} />
          <h1 className={authPageStyles.heading}>{t("join.loading")}</h1>
        </div>
      )}

      {state === "ready" && summary && (
        <div className={authPageStyles.centered}>
          <Users size={48} className={authPageStyles.icon} />
          <h1 className={authPageStyles.heading}>{copy.invitation}</h1>
          <p className={authPageStyles.sub}>{summary.name}</p>
          {(summary.startDate || summary.endDate) && (
            <p className={authPageStyles.sub}>
              <CalendarDays size={15} aria-hidden /> {summary.startDate ?? "…"} — {summary.endDate ?? "…"}
            </p>
          )}
          <p className={authPageStyles.sub}>{copy.participants}: {summary.participants} / 8</p>
          <Button type="button" variant="primary" size="md" block onClick={() => void accept()}>
            {copy.accept}
          </Button>
          <Button type="button" variant="outline" size="md" block onClick={() => void decline()}>
            {copy.decline}
          </Button>
        </div>
      )}

      {state === "success" && (
        <div className={authPageStyles.centered}>
          <CheckCircle size={48} className={authPageStyles.icon} />
          <h1 className={authPageStyles.heading}>{t("join.success")}</h1>
        </div>
      )}

      {state === "declined" && (
        <div className={authPageStyles.centered}>
          <CheckCircle size={48} className={authPageStyles.icon} />
          <h1 className={authPageStyles.heading}>{copy.decline}</h1>
          <p className={authPageStyles.sub}>{copy.declined}</p>
          <Button type="button" variant="outline" size="md" block onClick={() => router.push(withLocale("/dashboard/trips", locale))}>
            {t("join.backHome")}
          </Button>
        </div>
      )}

      {state === "error" && (
        <div className={authPageStyles.centered}>
          <AlertCircle size={48} style={{ color: "var(--c-danger)" }} />
          <h1 className={authPageStyles.heading}>{t("join.error")}</h1>
          <p className={authPageStyles.sub}>{errorMsg}</p>
          <Button type="button" variant="outline" size="md" block onClick={() => router.push(withLocale("/dashboard/trips", locale))}>
            {t("join.backHome")}
          </Button>
        </div>
      )}
    </AuthExperienceShell>
  );
}

export function JoinTripClient() {
  return (
    <Suspense fallback={null}>
      <JoinTripInner />
    </Suspense>
  );
}
