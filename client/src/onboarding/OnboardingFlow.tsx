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

const TOTAL_STEPS = 8;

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

  const handleBack = useCallback(() => {
    if (state.step === "inviteFriends") {
      setState((s) => ({ ...s, step: "tripType" }));
    } else if (state.step === "placeholder") {
      if (state.tripType === "friends") {
        setState((s) => ({ ...s, step: "inviteFriends" }));
      } else {
        setState((s) => ({ ...s, step: "tripType" }));
      }
    }
  }, [state.step, state.tripType]);

  const handleNext = useCallback(() => {
    if (state.step === "tripType") {
      if (state.tripType === "friends") {
        setState((s) => ({ ...s, step: "inviteFriends" }));
      } else if (state.tripType === "solo") {
        console.log("[onboarding] Solo trip → next placeholder");
        setState((s) => ({ ...s, step: "placeholder" }));
      }
    } else if (state.step === "inviteFriends") {
      console.log("[onboarding] Invite friends complete. State:", state);
      setState((s) => ({ ...s, step: "placeholder" }));
    } else if (state.step === "placeholder") {
      console.log("[onboarding] Continue from placeholder");
    }
  }, [state]);

  const handleSaveExit = useCallback(() => {
    console.log("[onboarding] Save & Exit. State:", state);
    router.push("/dashboard");
  }, [state, router]);

  const handleSkip = useCallback(() => {
    console.log("[onboarding] Skipped invite step");
    setState((s) => ({ ...s, step: "placeholder" }));
  }, []);

  const isPlaceholder = state.step === "placeholder";

  return (
    <OnboardingLayout
      currentStep={currentStepInfo.num}
      totalSteps={TOTAL_STEPS}
      stepLabel={t(currentStepInfo.labelKey)}
      onBack={handleBack}
      onNext={handleNext}
      onSaveExit={handleSaveExit}
      backDisabled={state.step === "tripType"}
      nextDisabled={state.step === "tripType" && !state.tripType}
      showSkip={state.step === "inviteFriends"}
      onSkip={handleSkip}
      nextLabel={
        state.step === "inviteFriends"
          ? t("onboarding.continue")
          : isPlaceholder
            ? t("onboarding.continue")
            : undefined
      }
    >
      {state.step === "tripType" && (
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
          onRemoveFriend={handleRemoveFriend}
          onAddEmail={handleAddEmail}
          onRemoveEmail={handleRemoveEmail}
          onClearAll={handleClearAll}
        />
      )}

      {isPlaceholder && (
        <div style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: "12px",
          padding: "48px 0",
          color: "var(--c-text-muted)",
          textAlign: "center",
        }}>
          <p style={{ fontSize: "15px" }}>{t("onboarding.nextStepPlaceholder")}</p>
        </div>
      )}
    </OnboardingLayout>
  );
}
