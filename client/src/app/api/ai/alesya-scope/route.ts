import { NextRequest, NextResponse } from "next/server";
import { classifyAlesyaScope, type AlesyaSurface } from "@/lib/alesyaCore";

const SURFACES: AlesyaSurface[] = [
  "group-chat",
  "dashboard",
  "onboarding",
  "trip-section",
  "legacy-chat",
];

export async function POST(req: NextRequest) {
  try {
    const { message, surface } = await req.json();
    const resolvedSurface: AlesyaSurface = SURFACES.includes(surface) ? surface : "group-chat";
    const result = await classifyAlesyaScope(String(message ?? ""), resolvedSurface);
    return NextResponse.json(result);
  } catch {
    return NextResponse.json({
      allowed: false,
      type: "off-topic",
      wantsRoute: false,
      reply: undefined,
    });
  }
}
