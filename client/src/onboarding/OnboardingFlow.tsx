"use client";

import { useState, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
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
import { DEFAULT_DEPARTURE } from "./onboardingTypes";
import { INITIAL_PARTICIPANTS } from "./onboardingMockData";
import { RoutePlanningStep } from "./RoutePlanningStep";

const TOTAL_STEPS = 9;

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

const STEP_LABELS: Record<OnboardingStep, string> = {
  tripType: "Trip Type",
  inviteFriends: "Invite Friends",
  budget: "Budget",
  departure: "Departure",
  tripGoal: "Trip Goal",
  dates: "Dates",
  routePlanning: "Route Planning",
  transport: "Transport",
  placeholder: "Trip Summary",
};

const DEFAULT_ALLOCATION: BudgetAllocation = {
  transport: 30,
  stay: 45,
  food: 15,
  fun: 10,
};

function getDefaultTravelDates(): TravelDates {
  const now = new Date();
  const dep = new Date(now);
  dep.setDate(dep.getDate() + 7);
  const ret = new Date(now);
  ret.setDate(ret.getDate() + 14);
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    departureDate: `${dep.getFullYear()}-${pad(dep.getMonth() + 1)}-${pad(dep.getDate())}`,
    returnDate: `${ret.getFullYear()}-${pad(ret.getMonth() + 1)}-${pad(ret.getDate())}`,
    flexibleDates: false,
  };
}

const DEFAULT_ROUTE_PLANNING: RoutePlanningState = {
  selectedRouteStops: [],
  recommendedPlaceIds: [],
  selectedPlaceModalId: null,
  lastAlesyaQuery: "",
};

const DEFAULT_TRANSPORT: TransportState = {
  preferredTransport: "car",
  segments: [],
};

export function OnboardingFlow() {
  const { t } = useTranslation();
  const router = useRouter();

  const [state, setState] = useState<OnboardingState>({
    step: "tripType",
    tripType: null,
    selectedFriends: [...INITIAL_PARTICIPANTS],
    emailInvites: [],
    budgetMode: "use-budget",
    budgetAmount: 3500,
    budgetCurrency: "BYN",
    budgetAllocation: { ...DEFAULT_ALLOCATION },
    departureLocation: { ...DEFAULT_DEPARTURE },
    selectedTripGoal: "culture",
    travelDates: getDefaultTravelDates(),
    routePlanning: { ...DEFAULT_ROUTE_PLANNING },
    transport: { ...DEFAULT_TRANSPORT },
  });

  const currentStepInfo = STEP_MAP[state.step];

  const alesyaContext = useMemo(() => ({
    step: STEP_LABELS[state.step],
    tripType: state.tripType,
    friendsCount: state.selectedFriends.length,
    friendNames: state.selectedFriends.map((f) => f.name),
    budgetMode: state.budgetMode,
    budgetAmount: state.budgetAmount,
    budgetCurrency: state.budgetCurrency,
    budgetAllocation: state.budgetAllocation,
    departureLocation: state.departureLocation.label,
    departureSource: state.departureLocation.source,
    selectedTripGoal: state.selectedTripGoal,
    departureDate: state.travelDates.departureDate,
    returnDate: state.travelDates.returnDate,
    flexibleDates: state.travelDates.flexibleDates,
    routeStopIds: state.routePlanning.selectedRouteStops.map((s) => s.placeId),
    preferredTransport: state.transport.preferredTransport,
    transportSegments: state.transport.segments,
  }), [state.step, state.tripType, state.selectedFriends, state.budgetMode, state.budgetAmount, state.budgetCurrency, state.budgetAllocation, state.departureLocation, state.selectedTripGoal, state.travelDates, state.routePlanning, state.transport]);

  const handleSelectTripType = useCallback((type: TripType) => {
    setState((s) => {
      if (type === "solo") {
        return { ...s, tripType: "solo", step: "budget" };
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

  const handleAddEmailInvite = useCallback((invite: OnboardingEmailInvite) => {
    setState((s) => {
      const exists = s.emailInvites.some(
        (item) => item.email.toLowerCase() === invite.email.toLowerCase(),
      );
      if (exists) return s;
      return {
        ...s,
        emailInvites: [...s.emailInvites, invite],
      };
    });
  }, []);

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
    setState((s) => ({ ...s, budgetCurrency: currency }));
  }, []);

  const handleBudgetAllocationChange = useCallback((allocation: BudgetAllocation) => {
    setState((s) => ({ ...s, budgetAllocation: allocation }));
  }, []);

  const handleDepartureLocationChange = useCallback((location: DepartureLocation) => {
    setState((s) => ({ ...s, departureLocation: location }));
  }, []);

  const handleTripGoalChange = useCallback((goal: TripGoal) => {
    setState((s) => ({ ...s, selectedTripGoal: goal }));
  }, []);

  const handleTravelDatesChange = useCallback((dates: TravelDates) => {
    setState((s) => ({ ...s, travelDates: dates }));
  }, []);

  const handleRoutePlanningChange = useCallback((rp: RoutePlanningState) => {
    setState((s) => ({ ...s, routePlanning: rp }));
  }, []);

  const handleTransportChange = useCallback((transport: TransportState) => {
    setState((s) => ({ ...s, transport }));
  }, []);

  const handleBack = useCallback(() => {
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
  }, [state.step, state.tripType]);

  const handleNext = useCallback(() => {
    if (state.step === "budget") {
      setState((s) => ({ ...s, step: "departure" }));
    } else if (state.step === "inviteFriends") {
      setState((s) => ({ ...s, step: "budget" }));
    } else if (state.step === "departure") {
      setState((s) => ({ ...s, step: "tripGoal" }));
    } else if (state.step === "tripGoal") {
      setState((s) => ({ ...s, step: "dates" }));
    } else if (state.step === "dates") {
      console.log("[onboarding] Dates complete. State:", state);
      setState((s) => ({ ...s, step: "routePlanning" }));
    } else if (state.step === "routePlanning") {
      console.log("[onboarding] Route planning complete. Route stops:", state.routePlanning.selectedRouteStops);
      setState((s) => ({ ...s, step: "transport" }));
    } else if (state.step === "transport") {
      console.log("[onboarding] Transport complete. Segments:", state.transport.segments);
      setState((s) => ({ ...s, step: "placeholder" }));
    } else if (state.step === "placeholder") {
      console.log("[onboarding] Continue from placeholder");
    }
  }, [state]);

  const handleSaveExit = useCallback(() => {
    console.log("[onboarding] Save & Exit. State:", state);
    router.push("/dashboard");
  }, [state, router]);

  const handleOpenPlanner = useCallback(() => {
    console.log("[onboarding] Final trip JSON:", state);
    router.push("/dashboard/planner");
  }, [state, router]);

  const handleSkip = useCallback(() => {
    if (state.step === "inviteFriends") {
      console.log("[onboarding] Skipped invite step");
      setState((s) => ({ ...s, step: "budget" }));
    } else if (state.step === "budget") {
      console.log("[onboarding] Skipped budget step");
      setState((s) => ({ ...s, step: "departure" }));
    }
  }, [state.step]);

  const isStep1 = state.step === "tripType";
  const isPlaceholder = state.step === "placeholder";
  const isDeparture = state.step === "departure";
  const isDates = state.step === "dates";
  const isRoutePlanning = state.step === "routePlanning";
  const isTransport = state.step === "transport";

  return (
    <OnboardingLayout
      currentStep={currentStepInfo.num}
      totalSteps={TOTAL_STEPS}
      stepLabel={t(currentStepInfo.labelKey)}
      onBack={handleBack}
      onNext={handleNext}
      onSaveExit={handleSaveExit}
      backDisabled={isStep1}
      nextDisabled={false}
      hideNext={isStep1 || isPlaceholder}
      showSkip={state.step === "inviteFriends" || state.step === "budget"}
      onSkip={handleSkip}
      skipLabel={state.step === "budget" ? t("onboarding.skipStep") : undefined}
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
          selectedTripGoal={state.selectedTripGoal}
          onSelectTripGoal={handleTripGoalChange}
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
          travelDates={state.travelDates}
          routePlanning={state.routePlanning}
          onRoutePlanningChange={handleRoutePlanningChange}
        />
      )}

      {isTransport && (
        <TransportStep
          transport={state.transport}
          routeStops={state.routePlanning.selectedRouteStops}
          onTransportChange={handleTransportChange}
        />
      )}

      {isPlaceholder && (
        <TripSummaryStep
          state={state}
          onOpenPlanner={handleOpenPlanner}
        />
      )}
    </OnboardingLayout>
  );
}
