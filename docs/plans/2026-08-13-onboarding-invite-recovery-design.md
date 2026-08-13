# Onboarding invite and draft recovery

## Approved behavior

- A locally restored onboarding draft is verified against the API before reuse.
- If the draft no longer exists, onboarding creates one replacement draft and retries the requested save or invitation once.
- Link and email invitations use the replacement draft, so all actions reference the same persisted trip.
- Step 7 shows a localized **Create later** header action. It clears every selected route/service stop, clears any persisted route rows, keeps the departure point in creation state, and continues to step 8.
- The route workspace renders that departure point even when there are no persisted stops.
- Email invite delivery is reported as successful only when the configured mail provider confirms the send.

## Scope

No endpoint or schema changes. The change is limited to onboarding draft recovery, step-7 skip behavior, invitation delivery status, and four-locale copy.
