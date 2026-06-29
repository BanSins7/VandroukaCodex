import { NextRequest, NextResponse } from "next/server";
import { classifyAlesyaScopeLegacy } from "@/lib/alesyaCore";

export async function POST(req: NextRequest) {
  try {
    const { message } = await req.json();
    const result = await classifyAlesyaScopeLegacy(message ?? "");
    return NextResponse.json(result);
  } catch {
    return NextResponse.json({
      isTravelRelated: false,
      wantsRoute: false,
      reply: undefined,
    });
  }
}
