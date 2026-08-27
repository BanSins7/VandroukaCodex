export async function GET() {
  return Response.json(
    { error: "Продуктовая аналитика удалена из BELTRIP Admin." },
    { status: 410 },
  );
}
