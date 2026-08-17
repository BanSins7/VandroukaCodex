"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BusFront,
  CalendarDays,
  Check,
  Compass,
  Footprints,
  MapPinned,
  RotateCcw,
  Search,
  ShieldCheck,
  Users,
  Wallet,
} from "lucide-react";
import { ApiError } from "@/lib/apiClient";
import { catalogPhotoApiUrl } from "@/lib/catalogPhoto";
import { catalogSourceLabel } from "@/lib/catalogLocations";
import {
  createGuestPlannerPreview,
  fetchGuestPlannerCatalog,
  loadPlannerSession,
  saveGuestImportDraft,
  savePlannerSession,
  type GuestPlannerDestination,
  type GuestPlannerForm,
  type GuestPlannerInterest,
  type GuestPlannerLocale,
  type GuestPlannerPlace,
  type GuestPlannerPreview,
} from "@/lib/guestPlanner";
import { isSupportedLocale, withLocale } from "@/i18n/locales";
import styles from "./GuestPlannerClient.module.scss";

const GuestRouteMap = dynamic(() => import("./GuestRouteMap"), {
  ssr: false,
  loading: () => <div className={styles.mapLoading} aria-hidden />,
});

type Step = 1 | 2 | 3 | 4;
type FieldErrors = Partial<Record<"departure" | "startDate" | "endDate" | "travelers" | "budget" | "poiIds", string>>;

const DESTINATIONS: GuestPlannerDestination[] = ["belarus", "minsk", "minsk-region", "brest-region", "grodno-region", "vitebsk-region", "gomel-region", "mogilev-region"];
const INTERESTS: GuestPlannerInterest[] = ["culture", "nature", "food", "entertainment"];

function todayIsoDate(): string {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

function addDaysIso(value: string, days: number): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const date = new Date(`${value}T00:00:00`);
  if (!Number.isFinite(date.getTime())) return undefined;
  date.setDate(date.getDate() + days);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

function openDatePicker(input: HTMLInputElement): void {
  try {
    input.showPicker?.();
  } catch {
    // Some browsers only allow showPicker from a direct user gesture.
  }
}

function blockManualDateTyping(event: KeyboardEvent<HTMLInputElement>): void {
  if (event.key.length === 1) event.preventDefault();
}

function currentLocale(language: string): GuestPlannerLocale {
  const code = language.slice(0, 2);
  return isSupportedLocale(code) ? code : "ru";
}

function newDraftId(): string {
  if (typeof crypto === "undefined") throw new Error("Secure browser random source unavailable");
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (value) => value.toString(16).padStart(2, "0"));
  return `${hex.slice(0, 4).join("")}-${hex.slice(4, 6).join("")}-${hex.slice(6, 8).join("")}-${hex.slice(8, 10).join("")}-${hex.slice(10).join("")}`;
}


function placeIdentity(place: GuestPlannerPlace): string {
  const name = place.name.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const [lat, lng] = place.coordinates;
  return `${name}|${Number.isFinite(lat) ? lat.toFixed(4) : ""}|${Number.isFinite(lng) ? lng.toFixed(4) : ""}`;
}

function dedupePlaces(items: GuestPlannerPlace[]): GuestPlannerPlace[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = placeIdentity(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function defaultForm(locale: GuestPlannerLocale): GuestPlannerForm {
  return {
    draftId: "",
    departure: { label: "", country: "", city: "" },
    destination: "belarus",
    startDate: "",
    endDate: "",
    travelers: 1,
    budget: 0,
    interests: [],
    poiIds: [],
    locale,
  };
}

export function GuestPlannerClient() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const locale = currentLocale(i18n.language);
  const [mounted, setMounted] = useState(false);
  const [step, setStep] = useState<Step>(1);
  const [form, setForm] = useState<GuestPlannerForm>(() => defaultForm(locale));
  const [travelersInput, setTravelersInput] = useState("1");
  const [budgetInput, setBudgetInput] = useState("0");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [catalog, setCatalog] = useState<GuestPlannerPlace[]>([]);
  const [catalogQuery, setCatalogQuery] = useState("");
  const [catalogCity, setCatalogCity] = useState("");
  const [catalogCities, setCatalogCities] = useState<string[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState("");
  const [selectionError, setSelectionError] = useState("");
  const [preview, setPreview] = useState<GuestPlannerPreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState("");

  useEffect(() => {
    if (mounted) return;
    const restored = loadPlannerSession();
    const restorableStep: Step = restored && restored.step >= 3 ? 2 : (restored?.step ?? 1);
    if (restored) {
      setForm({ ...restored.form, locale });
      setTravelersInput(String(restored.form.travelers));
      setBudgetInput(String(restored.form.budget));
      setStep(restorableStep);
    } else {
      setForm((current) => ({ ...current, draftId: newDraftId(), locale }));
    }
    const initialStep = restorableStep;
    history.replaceState({ ...(history.state ?? {}), guestPlannerStep: initialStep }, "", `#${["details", "places", "preview", "transport"][initialStep - 1]}`);
    setMounted(true);
  }, [locale, mounted]);

  useEffect(() => {
    const onPopState = (event: PopStateEvent) => {
      const requested = Number(event.state?.guestPlannerStep);
      if (requested === 1 || requested === 2 || requested === 3 || requested === 4) {
        setStep(requested);
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    setForm((current) => current.locale === locale ? current : { ...current, locale });
  }, [locale, mounted]);

  useEffect(() => {
    if (!mounted || !form.draftId || !form.startDate || !form.endDate) return;
    try {
      savePlannerSession(step, form);
    } catch {
      setPreviewError(t("guestPlanner.errors.storage"));
    }
  }, [form, mounted, step, t]);

  const goToStep = useCallback((next: Step) => {
    setStep(next);
    const hash = ["details", "places", "preview", "transport"][next - 1];
    history.pushState({ ...(history.state ?? {}), guestPlannerStep: next }, "", `#${hash}`);
  }, []);

  const validateDetails = useCallback(() => {
    const next: FieldErrors = {};
    if (form.departure.city.trim().length < 2) next.departure = t("guestPlanner.errors.departure");
    const start = Date.parse(`${form.startDate}T00:00:00Z`);
    const end = Date.parse(`${form.endDate}T00:00:00Z`);
    if (!form.startDate || !Number.isFinite(start)) next.startDate = t("guestPlanner.errors.startDate");
    if (!form.endDate || !Number.isFinite(end) || end < start || end - start > 60 * 86_400_000) next.endDate = t("guestPlanner.errors.endDate");
    if (!travelersInput.trim() || !Number.isInteger(form.travelers) || form.travelers < 1 || form.travelers > 8) next.travelers = t("guestPlanner.errors.travelers");
    if (!budgetInput.trim() || !Number.isInteger(form.budget) || form.budget < 0 || form.budget > 1_000_000) next.budget = t("guestPlanner.errors.budget");
    setErrors(next);
    return Object.keys(next).length === 0;
  }, [budgetInput, form, t, travelersInput]);

  const loadCatalog = useCallback(async () => {
    setCatalogLoading(true);
    setCatalogError("");
    try {
      const result = await fetchGuestPlannerCatalog({
        destination: form.destination,
        interests: form.interests,
        query: catalogQuery,
        city: catalogCity,
        freeOnly: form.budget === 0,
        locale,
      });
      setCatalog(dedupePlaces(result.items));
      setCatalogCities(result.cities ?? []);
    } catch (error) {
      const code = error instanceof ApiError ? error.message : "GUEST_PLANNER_CATALOG_UNAVAILABLE";
      setCatalogError(t(`guestPlanner.apiErrors.${code}`, { defaultValue: t("guestPlanner.errors.catalog") }));
    } finally {
      setCatalogLoading(false);
    }
  }, [catalogCity, catalogQuery, form.budget, form.destination, form.interests, locale, t]);

  useEffect(() => {
    setCatalogCity("");
  }, [form.destination]);

  useEffect(() => {
    if (!mounted || step !== 2) return;
    const timeout = window.setTimeout(() => void loadCatalog(), 250);
    return () => window.clearTimeout(timeout);
  }, [loadCatalog, mounted, step]);

  function continueToPlaces() {
    if (!validateDetails()) return;
    setPreview(null);
    goToStep(2);
  }

  function toggleInterest(interest: GuestPlannerInterest) {
    setForm((current) => ({
      ...current,
      interests: current.interests.includes(interest)
        ? current.interests.filter((item) => item !== interest)
        : [...current.interests, interest],
    }));
  }

  function togglePlace(place: GuestPlannerPlace) {
    setSelectionError("");
    setForm((current) => {
      if (current.poiIds.includes(place.id)) {
        return { ...current, poiIds: current.poiIds.filter((id) => id !== place.id) };
      }
      if (current.poiIds.length >= 5) {
        setSelectionError(t("guestPlanner.errors.poiLimit"));
        return current;
      }
      return { ...current, poiIds: [...current.poiIds, place.id] };
    });
  }

  async function buildPreview() {
    if (form.poiIds.length < 1) {
      setErrors((current) => ({ ...current, poiIds: t("guestPlanner.errors.poiRequired") }));
      return;
    }
    setErrors((current) => ({ ...current, poiIds: undefined }));
    setPreviewLoading(true);
    setPreviewError("");
    try {
      const result = await createGuestPlannerPreview({ ...form, locale });
      setPreview(result);
      saveGuestImportDraft(result);
      goToStep(3);
    } catch (error) {
      const code = error instanceof ApiError ? error.message : "GUEST_PLANNER_FAILED";
      setPreviewError(t(`guestPlanner.apiErrors.${code}`, { defaultValue: t("guestPlanner.errors.preview") }));
    } finally {
      setPreviewLoading(false);
    }
  }

  function saveRoute() {
    if (!preview) return;
    try {
      saveGuestImportDraft(preview);
      const importPath = withLocale("/planner/import", locale);
      router.push(`${withLocale("/auth", locale)}?redirect=${encodeURIComponent(importPath)}`);
    } catch {
      setPreviewError(t("guestPlanner.errors.storage"));
    }
  }

  const selectedPlaces = useMemo(() => {
    const byId = new Map(catalog.map((place) => [place.id, place]));
    return form.poiIds.flatMap((id) => byId.get(id) ? [byId.get(id)!] : []);
  }, [catalog, form.poiIds]);

  const stepLabels = [t("guestPlanner.steps.details"), t("guestPlanner.steps.places"), t("guestPlanner.steps.preview"), t("guestPlanner.steps.transport")];
  const numberFormat = useMemo(() => new Intl.NumberFormat(locale), [locale]);
  const durationLabel = preview?.plan.route.durationSeconds != null
    ? t("guestPlanner.preview.durationValue", { hours: Math.floor(preview.plan.route.durationSeconds / 3600), minutes: Math.round((preview.plan.route.durationSeconds % 3600) / 60) })
    : null;
  const minStartDate = todayIsoDate();
  const maxEndDate = addDaysIso(form.startDate, 60);

  if (!mounted) {
    return <div className={styles.page}><div className={styles.loadingState} role="status"><span />{t("guestPlanner.import.loading")}</div></div>;
  }

  return (
    <div className={styles.page} data-testid="guest-planner">
      <div className={styles.ambient} aria-hidden />
      <section className={styles.hero}>
        <p className={styles.eyebrow}><Compass size={16} /> {t("guestPlanner.eyebrow")}</p>
        <h1>{t("guestPlanner.title")}</h1>
        <p>{t("guestPlanner.subtitle")}</p>
        <div className={styles.promise}><ShieldCheck size={17} /> {t("guestPlanner.noRegistration")}</div>
      </section>

      <nav className={styles.stepper} aria-label={t("guestPlanner.steps.label")}>
        {stepLabels.map((label, index) => {
          const value = (index + 1) as Step;
          return (
            <button key={label} type="button" className={step === value ? styles.stepActive : step > value ? styles.stepDone : ""} onClick={() => value < step && goToStep(value)} disabled={value > step}>
              <span>{step > value ? <Check size={15} /> : value}</span>
              {label}
            </button>
          );
        })}
      </nav>

      {step === 1 && (
        <section className={styles.sheet} aria-labelledby="guest-details-title">
          <div className={styles.sheetHeading}>
            <div><span>01</span><h2 id="guest-details-title">{t("guestPlanner.details.title")}</h2></div>
            <p>{t("guestPlanner.details.subtitle")}</p>
          </div>
          <div className={styles.formGrid}>
            <label className={styles.field}>
              <span>{t("guestPlanner.fields.country")}</span>
              <input
                value={form.departure.country}
                onChange={(event) => setForm((current) => {
                  const country = event.target.value;
                  const label = [current.departure.city.trim(), country.trim()].filter(Boolean).join(", ");
                  return { ...current, departure: { ...current.departure, country, label } };
                })}
                placeholder={t("guestPlanner.fields.countryPlaceholder")}
              />
            </label>
            <label className={styles.field}>
              <span><MapPinned size={16} /> {t("guestPlanner.fields.city")}</span>
              <input
                data-testid="guest-departure"
                value={form.departure.city}
                onChange={(event) => setForm((current) => {
                  const city = event.target.value;
                  const label = [city.trim(), current.departure.country.trim()].filter(Boolean).join(", ");
                  return { ...current, departure: { ...current.departure, city, label } };
                })}
                placeholder={t("guestPlanner.fields.cityPlaceholder")}
                aria-invalid={!!errors.departure}
                aria-describedby={errors.departure ? "guest-departure-error" : undefined}
              />
              {errors.departure && <small id="guest-departure-error" className={styles.errorText}>{errors.departure}</small>}
            </label>
            <label className={`${styles.field} ${styles.fieldWide}`}>
              <span>{t("guestPlanner.fields.destination")}</span>
              <select data-testid="guest-destination" value={form.destination} onChange={(event) => setForm((current) => ({ ...current, destination: event.target.value as GuestPlannerDestination, poiIds: [] }))}>
                {DESTINATIONS.map((destination) => <option key={destination} value={destination}>{t(`guestPlanner.destinations.${destination}`)}</option>)}
              </select>
              <small>{t("guestPlanner.fields.destinationHint")}</small>
            </label>
            <label className={styles.field}>
              <span><CalendarDays size={16} /> {t("guestPlanner.fields.startDate")}</span>
              <input
                data-testid="guest-start-date"
                type="date"
                value={form.startDate}
                min={minStartDate}
                onClick={(event) => openDatePicker(event.currentTarget)}
                onFocus={(event) => openDatePicker(event.currentTarget)}
                onKeyDown={blockManualDateTyping}
                onChange={(event) => {
                  const startDate = event.target.value;
                  setForm((current) => ({
                    ...current,
                    startDate,
                    endDate: current.endDate && current.endDate < startDate ? "" : current.endDate,
                  }));
                }}
                aria-invalid={!!errors.startDate}
                aria-describedby={errors.startDate ? "guest-start-error" : undefined}
              />
              {errors.startDate && <small id="guest-start-error" className={styles.errorText}>{errors.startDate}</small>}
            </label>
            <label className={styles.field}>
              <span><CalendarDays size={16} /> {t("guestPlanner.fields.endDate")}</span>
              <input
                data-testid="guest-end-date"
                type="date"
                value={form.endDate}
                min={form.startDate || minStartDate}
                max={maxEndDate}
                onClick={(event) => openDatePicker(event.currentTarget)}
                onFocus={(event) => openDatePicker(event.currentTarget)}
                onKeyDown={blockManualDateTyping}
                onChange={(event) => setForm((current) => ({ ...current, endDate: event.target.value }))}
                aria-invalid={!!errors.endDate}
                aria-describedby={errors.endDate ? "guest-end-error" : undefined}
              />
              {errors.endDate && <small id="guest-end-error" className={styles.errorText}>{errors.endDate}</small>}
            </label>
            <label className={styles.field}>
              <span><Users size={16} /> {t("guestPlanner.fields.travelers")}</span>
              <input
                data-testid="guest-travelers"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                value={travelersInput}
                onChange={(event) => {
                  const digits = event.target.value.replace(/\D/g, "");
                  if (!digits) {
                    setTravelersInput("");
                    setForm((current) => ({ ...current, travelers: 0 }));
                    return;
                  }
                  const travelers = Math.min(8, Math.max(1, Number(digits)));
                  setTravelersInput(String(travelers));
                  setForm((current) => ({ ...current, travelers }));
                }}
                aria-invalid={!!errors.travelers}
                aria-describedby={errors.travelers ? "guest-travelers-error" : undefined}
              />
              {errors.travelers && <small id="guest-travelers-error" className={styles.errorText}>{errors.travelers}</small>}
            </label>
            <label className={styles.field}>
              <span><Wallet size={16} /> {t("guestPlanner.fields.budget")}</span>
              <div className={styles.moneyInput}>
                <input
                  data-testid="guest-budget"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  value={budgetInput}
                  onChange={(event) => {
                    const digits = event.target.value.replace(/\D/g, "");
                    if (!digits) {
                      setBudgetInput("");
                      setForm((current) => ({ ...current, budget: 0, poiIds: current.budget !== 0 ? [] : current.poiIds }));
                      return;
                    }
                    const normalized = digits.replace(/^0+(?=\d)/, "");
                    const budget = Math.min(1_000_000, Number(normalized));
                    setBudgetInput(String(budget));
                    setForm((current) => ({
                      ...current,
                      budget,
                      poiIds: budget === 0 && current.budget !== 0 ? [] : current.poiIds,
                    }));
                  }}
                  aria-invalid={!!errors.budget}
                  aria-describedby={errors.budget ? "guest-budget-error" : undefined}
                />
                <b>BYN</b>
              </div>
              {errors.budget && <small id="guest-budget-error" className={styles.errorText}>{errors.budget}</small>}
            </label>
          </div>
          <fieldset className={styles.interests}>
            <legend>{t("guestPlanner.fields.interests")}</legend>
            <div>{INTERESTS.map((interest) => <button key={interest} type="button" aria-pressed={form.interests.includes(interest)} onClick={() => toggleInterest(interest)}>{t(`guestPlanner.interests.${interest}`)}</button>)}</div>
          </fieldset>
          {form.budget === 0 && <div className={styles.zeroNote}><Footprints size={18} /><span><strong>{t("guestPlanner.zeroBudget.title")}</strong>{t("guestPlanner.zeroBudget.text")}</span></div>}
          <div className={styles.actionsEnd}><button data-testid="guest-continue" type="button" className={styles.primaryButton} onClick={continueToPlaces}>{t("guestPlanner.actions.choosePlaces")}<ArrowRight size={17} /></button></div>
        </section>
      )}

      {step === 2 && (
        <section className={styles.sheet} aria-labelledby="guest-places-title">
          <div className={styles.sheetHeading}>
            <div><span>02</span><h2 id="guest-places-title">{t("guestPlanner.places.title")}</h2></div>
            <p>{t("guestPlanner.places.counter", { count: form.poiIds.length })}</p>
          </div>
          <div className={styles.catalogToolbar}>
            <label className={styles.catalogSearch}>
              <Search size={18} />
              <span className={styles.srOnly}>{t("guestPlanner.places.search")}</span>
              <input type="search" value={catalogQuery} onChange={(event) => setCatalogQuery(event.target.value)} placeholder={t("guestPlanner.places.searchPlaceholder")} maxLength={80} />
            </label>
            <label className={styles.catalogCity}>
              <span>{t("catalog.city")}</span>
              <select value={catalogCity} onChange={(event) => setCatalogCity(event.target.value)}>
                <option value="">{t("catalog.allCities")}</option>
                {catalogCities.map((city) => <option key={city} value={city}>{city}</option>)}
              </select>
            </label>
          </div>
          <div className={styles.catalogCategories} aria-label={t("catalog.categoryFilter")}>
            <button type="button" aria-pressed={form.interests.length === 0} onClick={() => setForm((current) => ({ ...current, interests: [] }))}>{t("catalog.all")}</button>
            {INTERESTS.map((interest) => <button key={interest} type="button" aria-pressed={form.interests.includes(interest)} onClick={() => toggleInterest(interest)}>{t(`catalog.categories.${interest}`)}</button>)}
          </div>
          {selectionError && <p role="alert" className={styles.inlineAlert}>{selectionError}</p>}
          {errors.poiIds && <p role="alert" className={styles.inlineAlert}>{errors.poiIds}</p>}
          {catalogLoading && <div className={styles.loadingState} role="status"><span />{t("guestPlanner.places.loading")}</div>}
          {!catalogLoading && catalogError && <div className={styles.emptyState}><AlertTriangle size={25} /><p>{catalogError}</p><button type="button" onClick={() => void loadCatalog()}><RotateCcw size={16} />{t("guestPlanner.actions.retry")}</button></div>}
          {!catalogLoading && !catalogError && catalog.length === 0 && <div className={styles.emptyState}><MapPinned size={25} /><p>{t("guestPlanner.places.empty")}</p></div>}
          {!catalogLoading && !catalogError && catalog.length > 0 && (
            <div className={styles.catalogGrid}>
              {catalog.map((place) => {
                const selected = form.poiIds.includes(place.id);
                return (
                  <div key={place.id} className={`${styles.placeShell} ${selected ? styles.placeShellSelected : ""}`}>
                    <button data-testid={`guest-place-${place.id}`} type="button" className={styles.placeCard} aria-pressed={selected} onClick={() => togglePlace(place)}>
                      <span className={styles.placeIndex}>{selected ? form.poiIds.indexOf(place.id) + 1 : <Compass size={17} />}</span>
                      <span className={styles.placeMedia}>
                        {place.image && <img className={styles.placePhoto} src={catalogPhotoApiUrl(place.id)} alt="" loading="lazy" decoding="async" onError={(event) => { (event.currentTarget.closest(`.${styles.placeShell}`) as HTMLElement | null)?.remove(); }} />}
                        <span className={styles.placeCategory}>{t(`catalog.categories.${place.category}`)}</span>
                      </span>
                      <span className={styles.placeBody}>
                        <strong>{place.name}</strong>
                        <small>{[place.city, place.region].filter(Boolean).join(" · ") || t("guestPlanner.destinations.belarus")}</small>
                        <span>{place.description}</span>
                      </span>
                    </button>
                    <div className={styles.placeFooter}>
                      {place.sourceUrl && <a className={styles.placeSource} href={place.sourceUrl} target="_blank" rel="noopener noreferrer">{catalogSourceLabel(place.sourceUrl)} ↗</a>}
                      {(place.isFree || place.entryFee != null) && <span className={styles.placeMeta}>{place.isFree ? t("guestPlanner.places.free") : t("guestPlanner.places.fee", { amount: numberFormat.format(place.entryFee!) })}</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {selectedPlaces.length > 0 && <div className={styles.selectionStrip}>{selectedPlaces.map((place, index) => <span key={place.id}>{index + 1}. {place.name}</span>)}</div>}
          <div className={styles.actionsSplit}><button type="button" className={styles.secondaryButton} onClick={() => goToStep(1)}><ArrowLeft size={17} />{t("guestPlanner.actions.back")}</button><button data-testid="guest-build" type="button" className={styles.primaryButton} onClick={() => void buildPreview()} disabled={previewLoading}>{previewLoading ? t("guestPlanner.actions.building") : t("guestPlanner.actions.build")}<ArrowRight size={17} /></button></div>
          {previewError && <p role="alert" className={styles.inlineAlert}>{previewError}</p>}
        </section>
      )}

      {step === 3 && preview && (
        <section data-testid="guest-preview" className={`${styles.sheet} ${styles.previewSheet}`} aria-labelledby="guest-preview-title">
          <div className={styles.sheetHeading}>
            <div><span>03</span><h2 id="guest-preview-title">{t("guestPlanner.preview.title")}</h2></div>
          </div>
          <div className={styles.previewGrid}>
            <div className={styles.mapFrame}>
              <GuestRouteMap departure={preview.plan.departure} places={preview.plan.places} geometry={preview.plan.route.geometry} label={t("guestPlanner.preview.mapLabel")} />
              <span className={styles.mapStamp}>{t("guestPlanner.preview.poiCount", { count: preview.plan.places.length })}</span>
            </div>
            <aside className={styles.routeSummary}>
              <div className={styles.summaryNumbers}>
                <span><small>{t("guestPlanner.preview.distance")}</small><strong>{preview.plan.route.distanceMeters != null ? t("guestPlanner.preview.distanceValue", { value: numberFormat.format(Math.round(preview.plan.route.distanceMeters / 1000)) }) : "—"}</strong></span>
                <span><small>{t("guestPlanner.preview.duration")}</small><strong>{durationLabel ?? "—"}</strong></span>
              </div>
              {preview.plan.route.status === "degraded" && <div data-testid="guest-route-degraded" className={styles.degraded} role="status"><AlertTriangle size={20} /><span><strong>{t("guestPlanner.preview.degradedTitle")}</strong>{t(`guestPlanner.preview.${preview.plan.route.error === "DEPARTURE_NOT_RESOLVED" ? "departureUnavailable" : "providerUnavailable"}`)}</span></div>}
              {preview.plan.budget === 0 && <div className={styles.walkSuggestion}><Footprints size={18} />{t("guestPlanner.zeroBudget.preview")}</div>}
              <ol className={styles.routeList} aria-label={t("guestPlanner.preview.textAlternative")}>
                <li className={styles.departureStop}><span>0</span><div><strong>{preview.plan.departure.label}</strong><small>{t("guestPlanner.preview.transitOnly")}</small></div></li>
                {preview.plan.places.map((place, index) => <li key={place.id}><span>{index + 1}</span><div><strong>{place.name}</strong><small>{[place.city, place.region].filter(Boolean).join(" · ")}</small></div></li>)}
              </ol>
            </aside>
          </div>
          <div className={styles.conversion}><div><strong>{t("guestPlanner.conversion.title")}</strong><p>{t("guestPlanner.conversion.text")}</p></div><button data-testid="guest-save" type="button" className={styles.primaryButton} onClick={saveRoute}>{t("guestPlanner.actions.save")}<ArrowRight size={17} /></button></div>
          <div className={styles.actionsSplit}>
            <button type="button" className={styles.secondaryButton} onClick={() => goToStep(2)}><ArrowLeft size={17} />{t("guestPlanner.actions.edit")}</button>
            <button data-testid="guest-transport-next" type="button" className={styles.primaryButton} onClick={() => goToStep(4)}>{t("guestPlanner.actions.transport")}<ArrowRight size={17} /></button>
          </div>
          {preview.plan.route.status === "degraded" && <div className={styles.actionsEnd}><button type="button" className={styles.secondaryButton} onClick={() => void buildPreview()}><RotateCcw size={16} />{t("guestPlanner.actions.retryRoute")}</button></div>}
          {previewError && <p role="alert" className={styles.inlineAlert}>{previewError}</p>}
        </section>
      )}

      {step === 4 && preview && (
        <section data-testid="guest-transport" className={styles.sheet} aria-labelledby="guest-transport-title">
          <div className={styles.sheetHeading}>
            <div><span>04</span><h2 id="guest-transport-title">{t("guestPlanner.transport.title")}</h2></div>
            <p>{t("guestPlanner.transport.subtitle")}</p>
          </div>
          <div className={styles.conversion}>
            <div>
              <strong><BusFront size={22} aria-hidden /> {t("guestPlanner.transport.paywallTitle")}</strong>
              <p>{t("guestPlanner.transport.paywallText")}</p>
            </div>
            <button data-testid="guest-transport-pricing" type="button" className={styles.primaryButton} onClick={() => router.push(withLocale("/tariffs", locale))}>{t("guestPlanner.transport.cta")}<ArrowRight size={17} /></button>
          </div>
          <div className={styles.actionsSplit}>
            <button type="button" className={styles.secondaryButton} onClick={() => goToStep(3)}><ArrowLeft size={17} />{t("guestPlanner.actions.back")}</button>
            <button type="button" className={styles.secondaryButton} onClick={saveRoute}>{t("guestPlanner.actions.save")}<ArrowRight size={17} /></button>
          </div>
          {previewError && <p role="alert" className={styles.inlineAlert}>{previewError}</p>}
        </section>
      )}
    </div>
  );
}
