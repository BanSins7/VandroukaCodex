import { NextResponse } from "next/server";
export async function GET() {
  return NextResponse.json({ championships: [], deprecated: true }, { status: 410, headers: { "Cache-Control": "no-store" } });
}
