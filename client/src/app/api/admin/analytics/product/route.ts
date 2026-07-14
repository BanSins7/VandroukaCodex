import { NextRequest } from "next/server";

import { loadProductAnalytics } from "@/admin/posthog";
import { adminErrorResponse, requireAdmin } from "@/admin/server";

export async function GET(req: NextRequest) {
  try {
    await requireAdmin(req.headers);
    const requestedRange = req.nextUrl.searchParams.get("range") ?? "30d";
    const range = new Set(["7d", "30d", "90d", "365d", "all"]).has(requestedRange) ? requestedRange : "30d";
    return Response.json(await loadProductAnalytics(range));
  } catch (error) {
    return adminErrorResponse(error);
  }
}
