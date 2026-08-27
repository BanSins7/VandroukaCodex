import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json(
    { error: "Двухфакторная авторизация для BELTRIP Admin отключена." },
    { status: 410 },
  );
}
