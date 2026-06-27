"use client";

import { useState, useEffect, Suspense } from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { useTranslation } from "react-i18next";
import { Users, CheckCircle, AlertCircle, Loader } from "lucide-react";
import { Button } from "./ui/Button";
import { api, ApiError } from "@/lib/apiClient";
import { useAuthStore } from "@/store/authStore";
import { useTripsStore } from "@/store/tripsStore";
import { DEFAULT_LOCALE, getLocaleFromPath, withLocale } from "@/i18n/locales";
import styles from "./AuthScreen.module.scss";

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
  const { isAuthenticated, isGuest } = useAuthStore();
  const { fetchTrips, setActiveTrip } = useTripsStore();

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

    setState("loading");
    api
      .post<{ ok: boolean; tripId: string }>("/trips/join", { token })
      .then(async (data) => {
        setTripId(data.tripId);
        await fetchTrips();
        setActiveTrip(data.tripId);
        setState("success");
      })
      .catch((err) => {
        setErrorMsg(err instanceof ApiError ? err.message : t("join.joinError"));
        setState("error");
      });
  }, [token, isAuthenticated, isGuest, fetchTrips, setActiveTrip, t]);

  return (
    <div className={styles.screen}>
      <section className={styles.formSide}>
        <div className={styles.topRow}>
          <div className={styles.brand}>
            <span className={styles.mark}>V</span>Vandrouka
          </div>
        </div>

        <div className={styles.formCenter}>
          {state === "loading" && (
            <div className={styles.resetSuccess}>
              <Loader
                size={48}
                className={styles.resetIcon}
                style={{ animation: "spin 1s linear infinite" }}
              />
              <h1 className={styles.heading}>{t("join.loading")}</h1>
            </div>
          )}

          {state === "auth_required" && (
            <div className={styles.resetSuccess}>
              <Users size={48} className={styles.resetIcon} />
              <h1 className={styles.heading}>{t("join.authRequired")}</h1>
              <p className={styles.sub}>{t("join.authRequiredSub")}</p>
              <Button
                type="button"
                variant="primary"
                size="md"
                block
                onClick={() => router.push(authRedirect)}
              >
                {t("join.authBtn")}
              </Button>
            </div>
          )}

          {state === "success" && (
            <div className={styles.resetSuccess}>
              <CheckCircle size={48} className={styles.resetIcon} />
              <h1 className={styles.heading}>{t("join.success")}</h1>
              <p className={styles.sub}>{t("join.successSub")}</p>
              <Button
                type="button"
                variant="primary"
                size="md"
                block
                onClick={() =>
                  router.push(
                    withLocale(
                      tripId ? `/dashboard/trip/${tripId}` : "/dashboard/groups",
                      locale
                    )
                  )
                }
              >
                {t("join.openGroup")}
              </Button>
            </div>
          )}

          {state === "error" && (
            <div className={styles.resetSuccess}>
              <AlertCircle size={48} style={{ color: "var(--c-danger)" }} />
              <h1 className={styles.heading}>{t("join.error")}</h1>
              <p className={styles.sub}>{errorMsg}</p>
              <Button
                type="button"
                variant="outline"
                size="md"
                block
                onClick={() => router.push(withLocale("/", locale))}
              >
                {t("join.backHome")}
              </Button>
            </div>
          )}
        </div>

        <footer className={styles.bottom}>
          © {new Date().getFullYear()} Vandrouka · TIC Belarus
        </footer>
      </section>

      <section className={styles.visualSide} aria-hidden>
        <div className={styles.visualInner}>
          <header className={styles.visualHeader}>
            <span className={styles.visualTag}>{t("join.groupTripsTag")}</span>
            <h2 className={styles.visualTitle}>{t("join.visualTitle")}</h2>
            <p className={styles.visualSub}>{t("join.visualSub")}</p>
          </header>
        </div>
      </section>
    </div>
  );
}

export function JoinTripClient() {
  return (
    <Suspense fallback={null}>
      <JoinTripInner />
    </Suspense>
  );
}
