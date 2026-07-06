"use client";

import { useState, useEffect, Suspense } from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { useTranslation } from "react-i18next";
import { Users, CheckCircle, AlertCircle, Loader } from "lucide-react";
import { Button } from "./ui/Button";
import { AuthExperienceShell, authPageStyles } from "@/components/auth/AuthPageShell";
import { api, ApiError } from "@/lib/apiClient";
import { useAuthStore } from "@/store/authStore";
import { useTripsStore } from "@/store/tripsStore";
import { DEFAULT_LOCALE, getLocaleFromPath, withLocale } from "@/i18n/locales";
import { needsProfileSetup } from "@/lib/postAuthRedirect";

type State = "loading" | "success" | "error" | "auth_required";

function JoinTripInner() {
  const { t } = useTranslation();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const locale = getLocaleFromPath(pathname) ?? DEFAULT_LOCALE;
  const token = searchParams.get("token") ?? searchParams.get("trip") ?? "";
  const joinPath = withLocale(
    token ? `/join?token=${encodeURIComponent(token)}` : "/join",
    locale
  );
  const authRedirect = withLocale(
    `/auth?redirect=${encodeURIComponent(joinPath)}`,
    locale
  );
  const { isAuthenticated, isGuest, user } = useAuthStore();
  const fetchTrips = useTripsStore((s) => s.fetchTrips);
  const setActiveTrip = useTripsStore((s) => s.setActiveTrip);

  const [state, setState] = useState<State>("loading");
  const [tripId, setTripId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (!token) {
      setState("error");
      setErrorMsg(t("join.tokenMissing"));
      return;
    }
    if (!isAuthenticated || isGuest) {
      setState("auth_required");
      return;
    }
    if (needsProfileSetup(user)) {
      router.replace(
        withLocale(`/register?redirect=${encodeURIComponent(joinPath)}`, locale)
      );
      return;
    }

    setState("loading");
    api
      .post<{ ok: boolean; tripId: string }>("/trips/join", { token })
      .then(async (data) => {
        setTripId(data.tripId);
        await fetchTrips();
        setActiveTrip(data.tripId);
        setState("success");
        router.replace(withLocale(`/dashboard/trip/${data.tripId}`, locale));
      })
      .catch((err) => {
        setErrorMsg(err instanceof ApiError ? err.message : t("join.joinError"));
        setState("error");
      });
  }, [token, isAuthenticated, isGuest, user, fetchTrips, setActiveTrip, t, router, locale, joinPath]);

  return (
    <AuthExperienceShell hideAlesyaFab>
      {state === "loading" && (
        <div className={authPageStyles.centered}>
          <Loader size={48} className={authPageStyles.icon} style={{ animation: "spin 1s linear infinite" }} />
          <h1 className={authPageStyles.heading}>{t("join.loading")}</h1>
        </div>
      )}

      {state === "auth_required" && (
        <div className={authPageStyles.centered}>
          <Users size={48} className={authPageStyles.icon} />
          <h1 className={authPageStyles.heading}>{t("join.authRequired")}</h1>
          <p className={authPageStyles.sub}>{t("join.authRequiredSub")}</p>
          <Button type="button" variant="primary" size="md" block onClick={() => router.push(authRedirect)}>
            {t("join.authBtn")}
          </Button>
        </div>
      )}

      {state === "success" && (
        <div className={authPageStyles.centered}>
          <CheckCircle size={48} className={authPageStyles.icon} />
          <h1 className={authPageStyles.heading}>{t("join.success")}</h1>
          <p className={authPageStyles.sub}>{t("join.successSub")}</p>
          <Button
            type="button"
            variant="primary"
            size="md"
            block
            onClick={() =>
              router.push(
                withLocale(tripId ? `/dashboard/trip/${tripId}` : "/dashboard/groups", locale)
              )
            }
          >
            {t("join.openGroup")}
          </Button>
        </div>
      )}

      {state === "error" && (
        <div className={authPageStyles.centered}>
          <AlertCircle size={48} style={{ color: "var(--c-danger)" }} />
          <h1 className={authPageStyles.heading}>{t("join.error")}</h1>
          <p className={authPageStyles.sub}>{errorMsg}</p>
          <Button type="button" variant="outline" size="md" block onClick={() => router.push(withLocale("/", locale))}>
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
