# Contextual route actions, calendar deletion, and localized labels

## Approved behavior

- Alesya removes trip-placement wording from route mutations and resolves an omitted place only from the nearest unambiguous recent conversation context.
- Route additions accept explicit placement such as first, second, or last while retaining catalog/geocoder coordinate validation.
- Route leg labels are localized; a zero-minute leg is shown as walking distance instead of a numeric duration.
- The route stop menu no longer offers photo upload.
- Generated accommodation and meal estimates, plus their internal fallback source, are presented through localized user-facing labels.
- Every calendar event card exposes a top-left delete action that uses the existing server deletion and route synchronization flow.

## Safety boundaries

- No unverified coordinates are invented.
- Ambiguous conversational references still request clarification.
- Calendar deletion remains scoped to the selected trip and persisted event identifier.
- No dependency or schema upgrade is required.
