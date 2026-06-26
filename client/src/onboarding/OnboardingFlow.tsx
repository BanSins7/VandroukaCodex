"use client";

import { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import { OnboardingLayout } from "./OnboardingLayout";
import { TripTypeStep } from "./TripTypeStep";
import { InviteFriendsStep } from "./InviteFriendsStep";
import type {
  OnboardingStep,
  TripType,
  OnboardingParticipant,
  OnboardingEmailInvite,
  OnboardingState,
} from "./onboardingTypes";
import { INITIAL_PARTICIPANTS } from "./onboardingMockData";

const STEP_MAP: Record<OnboardingStep, { num: number; labelKey: string }> = {
  tripType: { num: 1, labelKey: "onboarding.stepLabelTripType" },
  inviteFriends: { num: 2, labelKey: "onboarding.stepLabelInviteFriends" },
  placeholder: { num: 3, labelKey: "onboarding.stepLabelPlaceholder" },
};

const TOTAL_STEPS = 7;

export function OnboardingFlow() {
  const { t } = useTranslation();
  const router = useRouter();

  const [state, setState] = useState<OnboardingState>({
    step: "tripType",
    tripType: null,
    selectedFriends: [...INITIAL_PARTICIPANTS],
    emailInvites: [],
  });

  const currentStepInfo = STEP_MAP[state.step];

  const handleSelectTripType = useCallback((type: TripType) => {
    setState((s) => ({ ...s, tripType: type }));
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

  const handleAddEmail = useCallback((invite: OnboardingEmailInvite) => {
    setState((s) => ({
      ...s,
      emailInvites: [...s.emailInvites, invite],
    }));
  }, []);

  const handleRemoveEmail = useCallback((id: string) => {
    setState((s) => ({
      ...s,
      emailInvites: s.emailInvites.filter((e) => e.id !== id),
    }));
  }, []);

  const handleClearAll = useCallback(() => {
    setState((s) => ({
      ...s,
      selectedFriends: [],
      emailInvites: [],
    }));
  }, []);

  const handleInviteMore = useCallback(() => {
    setState((s) => ({ ...s, step: "inviteFriends" }));
  }, []);

  const handleBack = useCallback(() => {
    if (state.step === "inviteFriends") {
      setState((s) => ({ ...s, step: "tripType" }));
    }
  }, [state.step]);

  const handleNext = useCallback(() => {
    if (state.step === "tripType") {
      console.log("[onboarding] Trip type selected:", state.tripType, "Friends:", state.selectedFriends.length);
      // In future: advance to next real step
      // For now, log state and stay or go to placeholder
    } else if (state.step === "inviteFriends") {
      console.log("[onboarding] Invite friends complete. State:", state);
    }
  }, [state]);

  const handleSaveExit = useCallback(() => {
    console.log("[onboarding] Save & Exit. Current state:", state);
    router.push("/dashboard");
  }, [state, router]);

  const handleSkip = useCallback(() => {
    console.log("[onboarding] Skipped invite step");
    setState((s) => ({ ...s, step: "tripType" }));
  }, []);

  return (
    <OnboardingLayout
      currentStep={currentStepInfo.num}
      totalSteps={TOTAL_STEPS}
      stepLabel={t(currentStepInfo.labelKey)}
      onBack={handleBack}
      onNext={handleNext}
      onSaveExit={handleSaveExit}
      backDisabled={state.step === "tripType"}
      showSkip={state.step === "inviteFriends"}
      onSkip={handleSkip}
      nextLabel={state.step === "inviteFriends" ? t("onboarding.continue") : undefined}
    >
      {state.step === "tripType" && (
        <TripTypeStep
          tripType={state.tripType}
          onSelectTripType={handleSelectTripType}
          selectedFriends={state.selectedFriends}
          emailInvitesCount={state.emailInvites.length}
          onRemoveFriend={handleRemoveFriend}
          onInviteMore={handleInviteMore}
        />
      )}

      {state.step === "inviteFriends" && (
        <InviteFriendsStep
          selectedFriends={state.selectedFriends}
          emailInvites={state.emailInvites}
          onAddFriend={handleAddFriend}
          onRemoveFriend={handleRemoveFriend}
          onAddEmail={handleAddEmail}
          onRemoveEmail={handleRemoveEmail}
          onClearAll={handleClearAll}
        />
      )}
    </OnboardingLayout>
  );
}
