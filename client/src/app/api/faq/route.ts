import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json(
    { items: [], deprecated: true, message: "FAQ управляется через тексты сайта и блоки страниц." },
    { status: 410, headers: { "Cache-Control": "no-store" } },
  );
}
