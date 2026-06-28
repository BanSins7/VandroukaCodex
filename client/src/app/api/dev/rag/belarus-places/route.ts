import { NextRequest, NextResponse } from "next/server";

export async function GET(req: NextRequest) {
  if (process.env.NODE_ENV !== "development") {
    return NextResponse.json({ disabled: true }, { status: 404 });
  }

  const {
    getBelarusPlacesRagDevOnly,
    getBelarusPlacesRagMetaDevOnly,
    searchBelarusPlacesRagDevOnly,
  } = await import("@/dev/rag/belarusPlacesRag");

  const { searchParams } = new URL(req.url);
  const query = searchParams.get("q")?.trim() ?? "";
  const limit = Math.min(Math.max(Number(searchParams.get("limit") ?? 10) || 10, 1), 50);
  const [meta, items] = await Promise.all([
    getBelarusPlacesRagMetaDevOnly(),
    query
      ? searchBelarusPlacesRagDevOnly(query, limit)
      : getBelarusPlacesRagDevOnly().then((all) => all.slice(0, limit)),
  ]);

  return NextResponse.json({
    ok: true,
    developmentOnly: true,
    meta,
    items,
  });
}
