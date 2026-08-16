export async function POST() {
  return Response.json(
    {
      error: "AI is not available in the free onboarding flow",
      code: "FREE_ONBOARDING_AI_DISABLED",
    },
    { status: 403 },
  );
}
