"use client";

import { useState, useCallback, useEffect, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import { convertCurrency, convertToEur, roundToBudgetStep } from "@/lib/currencyRates";
import { useAuthStore } from "@/store/authStore";
import { useTripsStore } from "@/store/tripsStore";
import { useSubscriptionStore } from "@/store/subscriptionStore";
import type { TripCreationState } from "@/types/tripCreationState";
import { OnboardingLayout } from "./OnboardingLayout";
import { TripTypeStep } from "./TripTypeStep";
import { InviteFriendsStep } from "./InviteFriendsStep";
import { BudgetStep } from "./BudgetStep";
import { DepartureStep } from "./DepartureStep";
import { TripGoalStep } from "./TripGoalStep";
import { DatesStep } from "./DatesStep";
import { TransportStep } from "./TransportStep";
import { TripSummaryStep } from "./TripSummaryStep";
import type {
  OnboardingStep,
  TripType,
  OnboardingEmailInvite,
  OnboardingParticipant,
  BudgetMode,
  BudgetCurrency,
  BudgetAllocation,
  DepartureLocation,
  TripGoal,
  TravelDates,
  OnboardingState,
  RoutePlanningState,
  TransportState,
} from "./onboardingTypes";
import { DEFAULT_DEPARTURE, DEFAULT_TRAVEL_DATES } from "./onboardingTypes";
import { isDemoInviteEmail } from "@/lib/tripMembers";
import { findIncompleteOnboardingDraft, isOnboardingCreationState } from "@/lib/tripList";
import { categoryLimitsFromAllocation } from "@/lib/budgetAllocation";
import { materializeOnboardingRoute } from "@/lib/materializeOnboardingRoute";
import { saveTripBudget } from "@/hooks/useTripWorkspaceSections";
import { tripDurationDays } from "@/lib/tripTravelDates";
import { RoutePlanningStep } from "./RoutePlanningStep";
import { loadPlaceNames, placeName } from "@/lib/placeDirectory";
import { catalogCleanName } from "@/lib/catalogLocations";
import { track as trackAnalytics } from "@/analytics";
import { api, ApiError } from "@/lib/apiClient";

const TOTAL_STEPS = 9;
const ONBOARDING_LOCAL_DRAFT_KEY = "vandrouka.onboarding.draft.v1";

const STEP_MAP: Record<OnboardingStep, { num: number; labelKey: string }> = {
  tripType:      { num: 1, labelKey: "onboarding.stepLabelTripType" },
  inviteFriends: { num: 2, labelKey: "onboarding.stepLabelInviteFriends" },
  budget:        { num: 3, labelKey: "onboarding.stepLabelBudget" },
  departure:     { num: 4, labelKey: "onboarding.stepLabelDeparture" },
  tripGoal:      { num: 5, labelKey: "onboarding.stepLabelTripGoal" },
  dates:         { num: 6, labelKey: "onboarding.stepLabelDates" },
  routePlanning: { num: 7, labelKey: "onboarding.stepLabelRoutePlanning" },
  transport:     { num: 8, labelKey: "onboarding.stepLabelTransport" },
  placeholder:   { num: 9, labelKey: "onboarding.stepLabelPlaceholder" },
};

const DEFAULT_ALLOCATION: BudgetAllocation = {
  transport: 30,
  stay: 45,
  food: 15,
  fun: 10,
};

function isTravelDateRangeValid(dates: TravelDates): boolean {
  const startIso = dates.departureDate ?? dates.startDate;
  const endIso = dates.returnDate ?? dates.endDate;
  if (!startIso || !endIso) return false;
  const start = new Date(`${startIso}T00:00:00`);
  const end = new Date(`${endIso}T00:00:00`);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return start.getTime() >= today.getTime() && end.getTime() >= start.getTime();
}

const DEFAULT_ROUTE_PLANNING: RoutePlanningState = {
  routeInitialized: false,
  selectedRouteStops: [],
  servicePlaceIds: [],
  selectedServiceStops: [],
  recommendedPlaceIds: [],
  dismissedSuggestedPlaceIds: [],
  dismissedSuggestedEventIds: [],
  selectedPlaceModalId: null,
  lastAlesyaQuery: "",
};

const DEFAULT_TRANSPORT: TransportState = {
  preferredTransport: "car",
  segments: [],
};

function toCreationState(state: OnboardingState): TripCreationState {
  const startDate = state.travelDates.departureDate ?? state.travelDates.startDate;
  const endDate = state.travelDates.returnDate ?? state.travelDates.endDate;
  return {
    onboardingCompleted: false,
    step: state.step,
    tripType: state.tripType,
    selectedFriends: state.selectedFriends,
    emailInvites: state.emailInvites,
    budgetMode: state.budgetMode,
    budgetAmount: state.budgetAmount,
    budgetCurrency: state.budgetCurrency,
    budgetAllocation: state.budgetAllocation,
    departureLocation: {
      label: state.departureLocation.label,
      city: state.departureLocation.city ?? "",
      country: state.departureLocation.country ?? "",
      source: state.departureLocation.source,
      lat: state.departureLocation.lat,
      lng: state.departureLocation.lng,
    },
    selectedTripGoal: state.selectedTripGoal,
    selectedTripGoals: state.selectedTripGoals,
    customTripGoal: state.customTripGoal,
    travelDates: {
      ...state.travelDates,
      startDate,
      endDate,
      departureDate: startDate,
      returnDate: endDate,
    },
    routePlanning: state.routePlanning,
    transport: state.transport,
  };
}

/** A trip is named after its first stop; a failed lookup leaves a readable id. */
async function loadTripNamePlace(state: OnboardingState): Promise<void> {
  const firstStopId = state.routePlanning.selectedRouteStops[0]?.placeId;
  if (firstStopId) await loadPlaceNames([firstStopId]).catch(() => undefined);
}

const GOAL_LABEL_KEYS: Record<TripGoal, string> = {
  culture:  "onboarding.tripGoalCulture",
  castles:  "onboarding.tripGoalCastles",
  nature:   "onboarding.tripGoalNature",
  gastro:   "onboarding.tripGoalGastro",
  active:   "onboarding.tripGoalActive",
  family:   "onboarding.tripGoalFamily",
};

function buildTripName(state: OnboardingState, locale: string, t: (key: string, options?: Record<string, unknown>) => string) {
  const firstStopId = state.routePlanning.selectedRouteStops[0]?.placeId;
  if (firstStopId) {
    return t("onboarding.tripNameFromPlace", { place: placeName(firstStopId, locale) });
  }
  const city = state.departureLocation.city || t("onboarding.countryFallback");
  const customGoal = state.customTripGoal.trim();
  const goalLabel = customGoal || t(GOAL_LABEL_KEYS[state.selectedTripGoal] || GOAL_LABEL_KEYS.culture);
  return t("onboarding.tripNameFromGoal", { city, goal: goalLabel });
}

function buildTripDescription(_state: OnboardingState) {
  return "";
}

function shouldPersistOnboarding(snapshot: OnboardingState) {
  return snapshot.tripType != null;
}

function onboardingStateFromCreation(cs: TripCreationState): OnboardingState {
  return {
    step: (cs.step as OnboardingStep) ?? "tripType",
    tripType: cs.tripType as TripType | null,
    selectedFriends: cs.selectedFriends as OnboardingParticipant[],
    emailInvites: cs.emailInvites as OnboardingEmailInvite[],
    budgetMode: cs.budgetMode as BudgetMode,
    budgetAmount: cs.budgetAmount,
    budgetCurrency: cs.budgetCurrency,
    budgetAllocation: cs.budgetAllocation,
    departureLocation: {
      label: cs.departureLocation.label,
      city: cs.departureLocation.city || undefined,
      country: cs.departureLocation.country || undefined,
      source: cs.departureLocation.source as DepartureLocation["source"],
      lat: cs.departureLocation.lat,
      lng: cs.departureLocation.lng,
    },
    selectedTripGoal: cs.selectedTripGoal as TripGoal,
    selectedTripGoals: ((cs.selectedTripGoals?.length ? cs.selectedTripGoals : [cs.selectedTripGoal]) as TripGoal[]),
    customTripGoal: typeof cs.customTripGoal === "string" ? cs.customTripGoal : "",
    travelDates: {
      ...cs.travelDates,
      startDate: cs.travelDates.startDate ?? cs.travelDates.departureDate,
      endDate: cs.travelDates.endDate ?? cs.travelDates.returnDate,
      departureDate: cs.travelDates.departureDate ?? cs.travelDates.startDate ?? null,
      returnDate: cs.travelDates.returnDate ?? cs.travelDates.endDate ?? null,
    },
    routePlanning: {
      ...DEFAULT_ROUTE_PLANNING,
      ...(cs.routePlanning as Partial<RoutePlanningState>),
      selectedServiceStops: cs.routePlanning.selectedServiceStops ?? [],
    },
    transport: cs.transport as TransportState,
  };
}

export function OnboardingFlow() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isHydrated = useAuthStore((s) => s.isHydrated);
  const checkSessionExpiry = useAuthStore((s) => s.checkSessionExpiry);
  const initializeAuth = useAuthStore((s) => s.initializeAuth);
  const loginAsDevUser = useAuthStore((s) => s.loginAsDevUser);
  const createTrip = useTripsStore((s) => s.createTrip);
  const fetchTrips = useTripsStore((s) => s.fetchTrips);
  const deleteTrip = useTripsStore((s) => s.deleteTrip);
  const trips = useTripsStore((s) => s.trips);
  const updateTrip = useTripsStore((s) => s.updateTrip);
  const patchCreationState = useTripsStore((s) => s.patchCreationState);
  const sendInvites = useTripsStore((s) => s.sendInvites);
  const canAccessAlesya = useSubscriptionStore((s) => s.features.canAccessAlesya);
  const loadSubscription = useSubscriptionStore((s) => s.loadSubscription);

  const [state, setState] = useState<OnboardingState>({
    step: "tripType",
    tripType: null,
    selectedFriends: [],
    emailInvites: [],
    budgetMode: "use-budget",
    budgetAmount: 3500,
    budgetCurrency: "BYN",
    budgetAllocation: { ...DEFAULT_ALLOCATION },
    departureLocation: { ...DEFAULT_DEPARTURE },
    selectedTripGoal: "culture",
    selectedTripGoals: ["culture"],
    customTripGoal: "",
    travelDates: { ...DEFAULT_TRAVEL_DATES },
    routePlanning: { ...DEFAULT_ROUTE_PLANNING },
    transport: { ...DEFAULT_TRANSPORT },
  });
  const [draftTripId, setDraftTripId] = useState<string | null>(null);
  const draftTripIdRef = useRef<string | null>(null);
  const createDraftPromiseRef = useRef<Promise<string> | null>(null);
  const validatedDraftIdsRef = useRef<Set<string>>(new Set());
  const invalidDraftIdsRef = useRef<Set<string>>(new Set());
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const lastSavedStateRef = useRef("");
  const invitedEmailsRef = useRef<Set<string>>(new Set());
  const resumeAttemptedRef = useRef(false);
  const tripsLoadedRef = useRef(false);
  const isCompletingRef = useRef(false);
  const localDraftLoadedRef = useRef(false);
  const hasLocalDraftRef = useRef(false);
  const [isOpeningPlanner, setIsOpeningPlanner] = useState(false);
  const [completionError, setCompletionError] = useState<string | null>(null);
  const [subscriptionResolved, setSubscriptionResolved] = useState(false);
  const stepViewedAtRef = useRef(Date.now());
  const onboardingStartedRef = useRef(false);

  useEffect(() => {
    draftTripIdRef.current = draftTripId;
  }, [draftTripId]);

  useEffect(() => {
    if (!isHydrated) return;
    if (!isAuthenticated) {
      setSubscriptionResolved(true);
      return;
    }
    let cancelled = false;
    setSubscriptionResolved(false);
    void loadSubscription()
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setSubscriptionResolved(true);
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, isHydrated, loadSubscription]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(ONBOARDING_LOCAL_DRAFT_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as { state?: Partial<OnboardingState>; draftTripId?: string | null };
        if (saved.state) {
          hasLocalDraftRef.current = true;
          setState((current) => ({
            ...current,
            ...saved.state,
            budgetAllocation: { ...current.budgetAllocation, ...saved.state?.budgetAllocation },
            departureLocation: { ...current.departureLocation, ...saved.state?.departureLocation },
            travelDates: { ...current.travelDates, ...saved.state?.travelDates },
            routePlanning: { ...current.routePlanning, ...saved.state?.routePlanning },
            transport: { ...current.transport, ...saved.state?.transport },
            selectedTripGoals: saved.state.selectedTripGoals?.length
              ? saved.state.selectedTripGoals
              : [saved.state.selectedTripGoal ?? current.selectedTripGoal],
          }));
        }
        if (saved.draftTripId) {
          draftTripIdRef.current = saved.draftTripId;
          setDraftTripId(saved.draftTripId);
        }
      }
    } catch (error) {
      console.warn("[onboarding] local draft restore failed", error);
    } finally {
      localDraftLoadedRef.current = true;
    }
  }, []);

  useEffect(() => {
    if (!localDraftLoadedRef.current || isCompletingRef.current) return;
    try {
      localStorage.setItem(ONBOARDING_LOCAL_DRAFT_KEY, JSON.stringify({ state, draftTripId }));
    } catch (error) {
      console.warn("[onboarding] local draft save failed", error);
    }
  }, [draftTripId, state]);

  useEffect(() => {
    if (!isHydrated || !isAuthenticated) return;
    void fetchTrips().finally(() => {
      tripsLoadedRef.current = true;
    });
  }, [fetchTrips, isAuthenticated, isHydrated]);

  useEffect(() => {
    if (!isHydrated || !isAuthenticated || !tripsLoadedRef.current || resumeAttemptedRef.current) return;
    resumeAttemptedRef.current = true;

    if (hasLocalDraftRef.current) return;

    const draft = findIncompleteOnboardingDraft(trips);
    if (!draft?.creationState) return;

    draftTripIdRef.current = draft.id;
    setDraftTripId(draft.id);
    const restored = onboardingStateFromCreation(draft.creationState);
    setState(restored);
    lastSavedStateRef.current = JSON.stringify(restored);
  }, [isAuthenticated, isHydrated, trips]);

  useEffect(() => {
    checkSessionExpiry();
    void initializeAuth();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!isHydrated || isAuthenticated) return;
    if (process.env.NODE_ENV === "development") {
      void loginAsDevUser();
      return;
    }
    router.replace("/auth?redirect=/onboarding");
  }, [isHydrated, isAuthenticated, loginAsDevUser, router]);

  const invalidateDraftTrip = useCallback((tripId: string) => {
    validatedDraftIdsRef.current.delete(tripId);
    invalidDraftIdsRef.current.add(tripId);
    if (draftTripIdRef.current === tripId) {
      draftTripIdRef.current = null;
      setDraftTripId(null);
    }
  }, []);

  const ensureDraftTrip = useCallback(async (snapshot: OnboardingState) => {
    const existingDraft = findIncompleteOnboardingDraft(useTripsStore.getState().trips);
    const candidateIds = [...new Set([draftTripIdRef.current, existingDraft?.id].filter(Boolean))] as string[];

    for (const candidateId of candidateIds) {
      if (invalidDraftIdsRef.current.has(candidateId)) continue;
      if (!validatedDraftIdsRef.current.has(candidateId)) {
        try {
          const candidate = await api.get<{ creationState?: TripCreationState; creation_state?: TripCreationState }>(`/trips/${candidateId}`);
          const serverCreation = candidate.creationState ?? candidate.creation_state;
          // A completed/legacy trip must never be commandeered by a new wizard.
          if (!isOnboardingCreationState(serverCreation)) {
            invalidateDraftTrip(candidateId);
            continue;
          }
          validatedDraftIdsRef.current.add(candidateId);
        } catch (error) {
          if (!(error instanceof ApiError) || error.status !== 404) throw error;
          invalidateDraftTrip(candidateId);
          continue;
        }
      }

      draftTripIdRef.current = candidateId;
      setDraftTripId(candidateId);

      const staleDrafts = useTripsStore
        .getState()
        .trips.filter(
          (trip) =>
            trip.id !== candidateId &&
            !invalidDraftIdsRef.current.has(trip.id) &&
            isOnboardingCreationState(trip.creationState),
        );
      await Promise.all(staleDrafts.map((trip) => deleteTrip(trip.id).catch(() => undefined)));

      return candidateId;
    }

    if (!createDraftPromiseRef.current) {
      createDraftPromiseRef.current = createTrip(buildTripName(snapshot, i18n.language, t), buildTripDescription(snapshot))
        .then((tripId) => {
          validatedDraftIdsRef.current.add(tripId);
          draftTripIdRef.current = tripId;
          setDraftTripId(tripId);
          return tripId;
        })
        .finally(() => {
          createDraftPromiseRef.current = null;
        });
    }
    return createDraftPromiseRef.current;
  }, [createTrip, deleteTrip, invalidateDraftTrip]);

  const runWithDraftTrip = useCallback(async <T,>(
    snapshot: OnboardingState,
    action: (tripId: string) => Promise<T>,
  ): Promise<T> => {
    let tripId = await ensureDraftTrip(snapshot);
    try {
      return await action(tripId);
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 404) throw error;
      invalidateDraftTrip(tripId);
      tripId = await ensureDraftTrip(snapshot);
      return action(tripId);
    }
  }, [ensureDraftTrip, invalidateDraftTrip]);

  const syncFriendInvites = useCallback(async (snapshot: OnboardingState, tripId: string) => {
    if (snapshot.tripType !== "friends") return;

    const friendEmails = [
      ...snapshot.selectedFriends.map((friend) => friend.email).filter(Boolean),
      ...snapshot.emailInvites.map((invite) => invite.email),
    ]
      .map((email) => email!.trim().toLowerCase())
      .filter((email) => email && !isDemoInviteEmail(email));
    const freshEmails = [...new Set(friendEmails)].filter((email) => !invitedEmailsRef.current.has(email));
    if (freshEmails.length) {
      await sendInvites(tripId, freshEmails);
      freshEmails.forEach((email) => invitedEmailsRef.current.add(email));
    }
  }, [sendInvites]);

  const saveSnapshot = useCallback(async (snapshot: OnboardingState, options?: { completing?: boolean }) => {
    await loadTripNamePlace(snapshot);
    if (!isAuthenticated || !shouldPersistOnboarding(snapshot) || (isCompletingRef.current && !options?.completing)) return null;
    const startDate = snapshot.travelDates.departureDate ?? snapshot.travelDates.startDate ?? undefined;
    const endDate = snapshot.travelDates.returnDate ?? snapshot.travelDates.endDate ?? undefined;
    const creationPatch = options?.completing
      ? { ...toCreationState(snapshot), onboardingCompleted: true as const }
      : toCreationState(snapshot);
    const tripId = await runWithDraftTrip(snapshot, async (currentTripId) => {
      await patchCreationState(currentTripId, creationPatch);
      await updateTrip(currentTripId, {
        name: buildTripName(snapshot, i18n.language, t),
        description: buildTripDescription(snapshot),
        startDate,
        endDate,
        totalBudget: snapshot.budgetAmount,
        currency: snapshot.budgetCurrency,
        ...(snapshot.tripType === "friends" ? { workspaceMode: "group" as const } : {}),
      });
      return currentTripId;
    });
    if (!options?.completing) {
      void syncFriendInvites(snapshot, tripId).catch((error) => {
        console.warn("[onboarding] friend invite sync failed", error);
      });
    }
    return tripId;
  }, [isAuthenticated, patchCreationState, runWithDraftTrip, syncFriendInvites, updateTrip]);

  useEffect(() => {
    if (!isHydrated || !isAuthenticated || !shouldPersistOnboarding(state) || isCompletingRef.current) return;
    const serialized = JSON.stringify(state);
    if (serialized === lastSavedStateRef.current) return;

    const timer = window.setTimeout(() => {
      saveQueueRef.current = saveQueueRef.current
        .then(async () => {
          await saveSnapshot(state);
          lastSavedStateRef.current = serialized;
        })
        .catch((error) => {
          console.warn("[onboarding] autosave failed", error);
        });
    }, 450);

    return () => window.clearTimeout(timer);
  }, [isHydrated, isAuthenticated, saveSnapshot, state]);

  const currentStepInfo = STEP_MAP[state.step];

  useEffect(() => {
    trackAnalytics("onboarding_step_viewed", { step: state.step, step_number: currentStepInfo.num, total_steps: TOTAL_STEPS });
    stepViewedAtRef.current = Date.now();
  }, [currentStepInfo.num, state.step]);

  const alesyaContext = useMemo(() => ({
    step: t(currentStepInfo.labelKey),
    tripType: state.tripType,
    friendsCount: state.selectedFriends.length,
    friendNames: state.selectedFriends.map((f) => f.name),
    budgetMode: state.budgetMode,
    budgetAmount: state.budgetAmount,
    budgetCurrency: state.budgetCurrency,
    budgetAmountEur: convertToEur(state.budgetAmount, state.budgetCurrency),
    budgetAllocation: state.budgetAllocation,
    departureLocation: state.departureLocation.label,
    departureSource: state.departureLocation.source,
    selectedTripGoal: state.selectedTripGoal,
    selectedTripGoals: state.selectedTripGoals,
    customTripGoal: state.customTripGoal,
    startDate: state.travelDates.startDate ?? state.travelDates.departureDate,
    endDate: state.travelDates.endDate ?? state.travelDates.returnDate,
    nights: Math.max(
      0,
      tripDurationDays(
        (state.travelDates.departureDate ?? state.travelDates.startDate ?? "").slice(0, 10),
        (state.travelDates.returnDate ?? state.travelDates.endDate ?? "").slice(0, 10)
      ) - 1
    ),
    accommodationRequired: true,
    departureDate: state.travelDates.departureDate ?? state.travelDates.startDate,
    returnDate: state.travelDates.returnDate ?? state.travelDates.endDate,
    flexibleDates: state.travelDates.flexibleDates,
    routeStopIds: state.routePlanning.selectedRouteStops.map((s) => s.placeId),
    preferredTransport: state.transport.preferredTransport,
    transportSegments: state.transport.segments,
  }), [currentStepInfo.labelKey, state.tripType, state.selectedFriends, state.budgetMode, state.budgetAmount, state.budgetCurrency, state.budgetAllocation, state.departureLocation, state.selectedTripGoal, state.selectedTripGoals, state.customTripGoal, state.travelDates, state.routePlanning, state.transport, t]);

  const handleSelectTripType = useCallback((type: TripType) => {
    if (!onboardingStartedRef.current) {
      onboardingStartedRef.current = true;
      trackAnalytics("onboarding_started", { entry_point: "dashboard" });
    }
    setState((s) => {
      if (type === "solo") {
        return {
          ...s,
          tripType: "solo",
          step: "budget",
          selectedFriends: [],
          emailInvites: [],
        };
      }
      return { ...s, tripType: "friends", step: "inviteFriends" };
    });
  }, []);

  const handleRemoveFriend = useCallback((id: string) => {
    setState((s) => ({
      ...s,
      selectedFriends: s.selectedFriends.filter((f) => f.id !== id),
    }));
  }, []);

  const handleAddFriend = useCallback((friend: OnboardingParticipant) => {
    setState((s) => ({
      ...s,
      selectedFriends: [...s.selectedFriends, friend],
    }));
  }, []);

  const handleAddEmailInvite = useCallback(async (invite: OnboardingEmailInvite) => {
    const exists = state.emailInvites.some(
      (item) => item.email.toLowerCase() === invite.email.toLowerCase(),
    );
    if (exists) return;

    const nextState = {
      ...state,
      emailInvites: [...state.emailInvites, invite],
    };

    if (isAuthenticated && !isDemoInviteEmail(invite.email)) {
      await runWithDraftTrip(nextState, (tripId) => sendInvites(tripId, [invite.email]));
      invitedEmailsRef.current.add(invite.email.trim().toLowerCase());
    }

    setState(nextState);
  }, [isAuthenticated, runWithDraftTrip, sendInvites, state]);

  const handleClearAll = useCallback(() => {
    setState((s) => ({
      ...s,
      selectedFriends: [],
    }));
  }, []);

  const handleBudgetModeChange = useCallback((mode: BudgetMode) => {
    setState((s) => ({ ...s, budgetMode: mode }));
  }, []);

  const handleBudgetAmountChange = useCallback((amount: number) => {
    setState((s) => ({ ...s, budgetAmount: amount }));
  }, []);

  const handleBudgetCurrencyChange = useCallback((currency: BudgetCurrency) => {
    setState((s) => {
      if (s.budgetCurrency === currency) return s;
      const converted = convertCurrency(s.budgetAmount, s.budgetCurrency, currency);
      return {
        ...s,
        budgetCurrency: currency,
        budgetAmount: roundToBudgetStep(converted, currency),
      };
    });
  }, []);

  const handleBudgetAllocationChange = useCallback((allocation: BudgetAllocation) => {
    setState((s) => ({ ...s, budgetAllocation: allocation }));
  }, []);

  const handleDepartureLocationChange = useCallback((location: DepartureLocation) => {
    setState((s) => ({ ...s, departureLocation: location }));
  }, []);

  const handleTripGoalChange = useCallback((goal: TripGoal) => {
    setState((s) => {
      const selected = s.selectedTripGoals.includes(goal)
        ? (s.selectedTripGoals.length > 1 ? s.selectedTripGoals.filter((item) => item !== goal) : s.selectedTripGoals)
        : [...s.selectedTripGoals, goal];
      return { ...s, selectedTripGoals: selected, selectedTripGoal: selected[0] ?? goal };
    });
  }, []);

  const handleCustomTripGoalChange = useCallback((customTripGoal: string) => {
    setState((s) => ({ ...s, customTripGoal }));
  }, []);

  const handleTravelDatesChange = useCallback((dates: TravelDates) => {
    const startDate = dates.departureDate ?? dates.startDate;
    const endDate = dates.returnDate ?? dates.endDate;
    setState((s) => ({
      ...s,
      travelDates: {
        ...dates,
        startDate: startDate ?? null,
        endDate: endDate ?? null,
        departureDate: startDate ?? null,
        returnDate: endDate ?? null,
      },
    }));
  }, []);

  const handleRoutePlanningChange = useCallback((rp: RoutePlanningState) => {
    setState((s) => ({ ...s, routePlanning: rp }));
  }, []);

  const handleTransportChange = useCallback((transport: TransportState) => {
    setState((s) => ({ ...s, transport }));
  }, []);

  const handleBack = useCallback(() => {
    if (state.step === "tripType") {
      router.push("/dashboard/trips");
      return;
    }
    if (state.step === "inviteFriends") {
      setState((s) => ({ ...s, step: "tripType" }));
    } else if (state.step === "budget") {
      if (state.tripType === "friends") {
        setState((s) => ({ ...s, step: "inviteFriends" }));
      } else {
        setState((s) => ({ ...s, step: "tripType" }));
      }
    } else if (state.step === "departure") {
      setState((s) => ({ ...s, step: "budget" }));
    } else if (state.step === "tripGoal") {
      setState((s) => ({ ...s, step: "departure" }));
    } else if (state.step === "dates") {
      setState((s) => ({ ...s, step: "tripGoal" }));
    } else if (state.step === "routePlanning") {
      setState((s) => ({ ...s, step: "dates" }));
    } else if (state.step === "transport") {
      setState((s) => ({ ...s, step: "routePlanning" }));
    } else if (state.step === "placeholder") {
      setState((s) => ({ ...s, step: "transport" }));
    }
  }, [router, state.step, state.tripType]);

  const handleNext = useCallback(() => {
    if (state.step === "placeholder" || (state.step === "dates" && !isTravelDateRangeValid(state.travelDates))) return;
    trackAnalytics("onboarding_step_completed", {
      step: state.step,
      step_number: STEP_MAP[state.step].num,
      total_steps: TOTAL_STEPS,
      duration_seconds: Math.max(0, Math.round((Date.now() - stepViewedAtRef.current) / 1000)),
    });
    if (state.step === "budget") {
      setState((s) => ({ ...s, step: "departure" }));
    } else if (state.step === "inviteFriends") {
      setState((s) => ({ ...s, step: "budget" }));
    } else if (state.step === "departure") {
      setState((s) => ({ ...s, step: "tripGoal" }));
    } else if (state.step === "tripGoal") {
      setState((s) => ({ ...s, step: "dates" }));
    } else if (state.step === "dates") {
      if (!isTravelDateRangeValid(state.travelDates)) return;
      setState((s) => ({ ...s, step: "routePlanning" }));
    } else if (state.step === "routePlanning") {
      setState((s) => ({ ...s, step: "transport" }));
    } else if (state.step === "transport") {
      setState((s) => ({ ...s, step: "placeholder" }));
    }
  }, [state]);

  const handleSaveExit = useCallback(() => {
    saveQueueRef.current = saveQueueRef.current
      .then(async () => {
        await saveSnapshot(state);
      })
      .finally(() => router.push("/dashboard/trips"));
  }, [router, saveSnapshot, state]);

  const handleCreateInviteLink = useCallback(async () => {
    return runWithDraftTrip(state, (tripId) => useTripsStore.getState().createInviteLink(tripId));
  }, [runWithDraftTrip, state]);

  const handleOpenPlanner = useCallback(async () => {
    if (isOpeningPlanner || isCompletingRef.current) return;

    const loaderStartedAt = Date.now();
    const waitForLoaderAnimation = async () => {
      const remaining = 4000 - (Date.now() - loaderStartedAt);
      if (remaining > 0) {
        await new Promise<void>((resolve) => window.setTimeout(resolve, remaining));
      }
    };

    isCompletingRef.current = true;
    setIsOpeningPlanner(true);
    setCompletionError(null);

    const snapshot = {
      ...state,
      step: "placeholder" as const,
      routePlanning: {
        ...state.routePlanning,
        servicePlaceIds: [],
        selectedServiceStops: [],
      },
    };

    // Do not chain onto autosave queue — a hung POST /trips would block completion forever.
    saveQueueRef.current = Promise.resolve();

    let tripId: string | null = null;
    try {
      tripId = (await saveSnapshot(snapshot, { completing: true })) ?? draftTripIdRef.current;
      lastSavedStateRef.current = JSON.stringify(snapshot);

      if (tripId) {
        const { setActiveTrip, syncTrip, setRoute, setRoutePoints } = useTripsStore.getState();
        const routeStops = snapshot.routePlanning.selectedRouteStops;
        if (routeStops.length > 0) {
          const start = (snapshot.travelDates.departureDate ?? snapshot.travelDates.startDate)?.slice(0, 10) ?? "";
          const end = (snapshot.travelDates.returnDate ?? snapshot.travelDates.endDate)?.slice(0, 10) ?? "";
          const travelerCount = Math.max(
            1,
            1 + snapshot.selectedFriends.length + snapshot.emailInvites.length
          );
          const materializedRoute = await materializeOnboardingRoute(tripId, routeStops, {
            tripDays: tripDurationDays(start, end),
            locale: i18n.language,
            travelerCount,
            budgetAmount: snapshot.budgetAmount,
            budgetCurrency: snapshot.budgetCurrency,
            budgetAllocation: snapshot.budgetAllocation,
            selectedServiceStops: [],
            startDate: start || undefined,
            endDate: end || undefined,
            preferredTransport: snapshot.transport.preferredTransport,
          }).catch((error) => {
            console.warn("[onboarding] route materialize failed", error);
            return null;
          });
          if (materializedRoute?.routePoints.length) {
            setRoutePoints(tripId, materializedRoute.routePoints);
            setRoute(tripId, {
              destination: buildTripName(snapshot, i18n.language, t),
              description: buildTripDescription(snapshot),
              totalDuration: `${tripDurationDays(start, end)} ${t("onboarding.days")}`,
              points: materializedRoute.routePoints.map((point) => ({
                name: point.name,
                description: point.description,
                coordinates: point.coordinates,
                category: "sight",
                estimatedTime: point.estimatedTime,
              })),
            });
          }
        }
        if (snapshot.budgetMode === "use-budget" && snapshot.budgetAmount > 0) {
          await saveTripBudget(tripId, {
            total_budget: snapshot.budgetAmount,
            currency: snapshot.budgetCurrency,
            categories: categoryLimitsFromAllocation(
              snapshot.budgetAmount,
              snapshot.budgetAllocation
            ),
          }).catch((error) => {
            console.warn("[onboarding] budget seed failed", error);
          });
        }
        setActiveTrip(tripId);
        await syncTrip(tripId).catch((error) => {
          console.warn("[onboarding] post-complete sync failed", error);
        });
        void syncFriendInvites(snapshot, tripId).catch((error) => {
          console.warn("[onboarding] friend invite sync failed", error);
        });
      } else {
        throw new Error(t("onboarding.summaryCompleteNoTrip"));
      }

      localStorage.removeItem(ONBOARDING_LOCAL_DRAFT_KEY);
      trackAnalytics("onboarding_completed", {
        route_stop_count: snapshot.routePlanning.selectedRouteStops.length,
        trip_type: snapshot.tripType ?? "solo",
      });
      trackAnalytics("trip_created", { source: "onboarding" });
      await waitForLoaderAnimation();
      router.push(`/dashboard/trip/${tripId}`);
    } catch (error) {
      console.warn("[onboarding] complete onboarding failed", error);
      const fallbackTripId = draftTripIdRef.current;
      const message =
        error instanceof Error && error.message
          ? error.message
          : t("onboarding.summaryCompleteFailed");

      if (fallbackTripId) {
        try {
          await patchCreationState(fallbackTripId, {
            ...toCreationState(snapshot),
            onboardingCompleted: true,
          });
          const routeStops = snapshot.routePlanning.selectedRouteStops;
          if (routeStops.length > 0) {
            const start = (snapshot.travelDates.departureDate ?? snapshot.travelDates.startDate)?.slice(0, 10) ?? "";
            const end = (snapshot.travelDates.returnDate ?? snapshot.travelDates.endDate)?.slice(0, 10) ?? "";
            const travelerCount = Math.max(
              1,
              1 + snapshot.selectedFriends.length + snapshot.emailInvites.length
            );
            const materializedRoute = await materializeOnboardingRoute(fallbackTripId, routeStops, {
              tripDays: tripDurationDays(start, end),
              locale: i18n.language,
              travelerCount,
              budgetAmount: snapshot.budgetAmount,
              budgetCurrency: snapshot.budgetCurrency,
              budgetAllocation: snapshot.budgetAllocation,
              selectedServiceStops: [],
              startDate: start || undefined,
              endDate: end || undefined,
              preferredTransport: snapshot.transport.preferredTransport,
            }).catch(() => null);
            if (materializedRoute?.routePoints.length) {
              useTripsStore.getState().setRoutePoints(fallbackTripId, materializedRoute.routePoints);
              useTripsStore.getState().setRoute(fallbackTripId, {
                destination: buildTripName(snapshot, i18n.language, t),
                description: buildTripDescription(snapshot),
                totalDuration: `${tripDurationDays(start, end)} ${t("onboarding.days")}`,
                points: materializedRoute.routePoints.map((point) => ({
                  name: point.name,
                  description: point.description,
                  coordinates: point.coordinates,
                  category: "sight",
                  estimatedTime: point.estimatedTime,
                })),
              });
            }
          }
          useTripsStore.getState().setActiveTrip(fallbackTripId);
          localStorage.removeItem(ONBOARDING_LOCAL_DRAFT_KEY);
          await waitForLoaderAnimation();
          router.push(`/dashboard/trip/${fallbackTripId}`);
          return;
        } catch (patchError) {
          console.warn("[onboarding] local completion patch failed", patchError);
        }
      }

      setCompletionError(message);
    } finally {
      await waitForLoaderAnimation();
      isCompletingRef.current = false;
      setIsOpeningPlanner(false);
    }
  }, [
    isOpeningPlanner,
    i18n.language,
    patchCreationState,
    router,
    saveSnapshot,
    state,
    syncFriendInvites,
    t,
  ]);

  const handleSkip = useCallback(() => {
    if (state.step === "inviteFriends") {
      setState((s) => ({ ...s, step: "budget" }));
    } else if (state.step === "budget") {
      setState((s) => ({ ...s, step: "departure" }));
    } else if (state.step === "routePlanning") {
      const nextState: OnboardingState = {
        ...state,
        step: "transport",
        routePlanning: { ...DEFAULT_ROUTE_PLANNING },
      };
      setState(nextState);
      saveQueueRef.current = saveQueueRef.current
        .then(async () => {
          const tripId = await saveSnapshot(nextState);
          if (!tripId) return;
          await api.put(`/trips/${tripId}/route`, { stops: [], legs: [] });
          const { setRoute, setRoutePoints } = useTripsStore.getState();
          setRoute(tripId, null);
          setRoutePoints(tripId, []);
        })
        .catch((error) => {
          console.warn("[onboarding] create route later save failed", error);
        });
    }
    }, [saveSnapshot, state]);

  const isStep1 = state.step === "tripType";
  const isPlaceholder = state.step === "placeholder";
  const isDeparture = state.step === "departure";
  const isDates = state.step === "dates";
  const isRoutePlanning = state.step === "routePlanning";
  const isTransport = state.step === "transport";
  const datesNextDisabled = isDates && !isTravelDateRangeValid(state.travelDates);

  return (
    <OnboardingLayout
      currentStep={currentStepInfo.num}
      totalSteps={TOTAL_STEPS}
      stepLabel={t(currentStepInfo.labelKey)}
      onBack={handleBack}
      onNext={handleNext}
      onSaveExit={handleSaveExit}
      nextDisabled={datesNextDisabled}
      hideNext={isStep1 || isPlaceholder}
      showSkip={state.step === "inviteFriends" || state.step === "budget" || isRoutePlanning}
      onSkip={handleSkip}
      skipLabel={isRoutePlanning ? t("onboarding.createLater") : state.step === "budget" ? t("onboarding.skipStep") : undefined}
      nextLabel={
        state.step === "inviteFriends" || state.step === "departure" || state.step === "tripGoal" || isDates || isRoutePlanning
          ? t("onboarding.continue")
          : isTransport
          ? t("onboarding.transportNextStep")
          : undefined
      }
      alesyaContext={alesyaContext}
      wide={isDeparture || isDates || isTransport}
      fullscreen={isRoutePlanning}
      scrollFromTop={isTransport}
      hideAlesyaFab={isRoutePlanning}
    >
      {isStep1 && (
        <TripTypeStep
          tripType={state.tripType}
          onSelectTripType={handleSelectTripType}
        />
      )}

      {state.step === "inviteFriends" && (
        <InviteFriendsStep
          selectedFriends={state.selectedFriends}
          emailInvites={state.emailInvites}
          onAddFriend={handleAddFriend}
          onAddEmailInvite={handleAddEmailInvite}
          onRemoveFriend={handleRemoveFriend}
          onClearAll={handleClearAll}
          onCreateInviteLink={handleCreateInviteLink}
        />
      )}

      {state.step === "budget" && (
        <BudgetStep
          budgetMode={state.budgetMode}
          budgetAmount={state.budgetAmount}
          budgetCurrency={state.budgetCurrency}
          budgetAllocation={state.budgetAllocation}
          onBudgetModeChange={handleBudgetModeChange}
          onBudgetAmountChange={handleBudgetAmountChange}
          onBudgetCurrencyChange={handleBudgetCurrencyChange}
          onBudgetAllocationChange={handleBudgetAllocationChange}
        />
      )}

      {isDeparture && (
        <DepartureStep
          departureLocation={state.departureLocation}
          onDepartureLocationChange={handleDepartureLocationChange}
        />
      )}

      {state.step === "tripGoal" && (
        <TripGoalStep
          selectedTripGoals={state.selectedTripGoals}
          customTripGoal={state.customTripGoal}
          onSelectTripGoal={handleTripGoalChange}
          onCustomTripGoalChange={handleCustomTripGoalChange}
        />
      )}

      {isDates && (
        <DatesStep
          travelDates={state.travelDates}
          onTravelDatesChange={handleTravelDatesChange}
        />
      )}

      {isRoutePlanning && (
        <RoutePlanningStep
          departureLocation={state.departureLocation}
          selectedTripGoal={state.selectedTripGoal}
          selectedTripGoals={state.selectedTripGoals}
          customTripGoal={state.customTripGoal}
          paidAlesyaEnabled={canAccessAlesya}
          subscriptionResolved={subscriptionResolved}
          travelDates={state.travelDates}
          budgetMode={state.budgetMode}
          budgetAmount={state.budgetAmount}
          budgetCurrency={state.budgetCurrency}
          budgetAllocation={state.budgetAllocation}
          routePlanning={state.routePlanning}
          onRoutePlanningChange={handleRoutePlanningChange}
        />
      )}

      {isTransport && (
        <TransportStep
          transport={state.transport}
          departureLocation={state.departureLocation}
          routeStops={state.routePlanning.selectedRouteStops}
          travelDates={state.travelDates}
          onTransportChange={handleTransportChange}
        />
      )}

      {isPlaceholder && (
        <TripSummaryStep
          state={state}
          onOpenPlanner={handleOpenPlanner}
          isOpeningPlanner={isOpeningPlanner}
          completionError={completionError}
        />
      )}
    </OnboardingLayout>
  );
}
