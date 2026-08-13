import { NextRequest, NextResponse } from "next/server";
import { getPayload } from "payload";
import config from "@payload-config";
import { isPayloadDatabaseReachable } from "../cms/payloadDatabase";

const PAGES = new Set(["faq", "pricing", "profile-support"]);

export async function GET(req: NextRequest) {
  try {
    const page = req.nextUrl.searchParams.get("page") ?? "faq";
    const targetPage = PAGES.has(page) ? page : "faq";
    if (!(await isPayloadDatabaseReachable())) return NextResponse.json({ items: [] });

    const payload = await getPayload({ config });
    const result = await payload.find({
      collection: "faq-items",
      where: { page: { equals: targetPage } },
      sort: "position",
      limit: 200,
      pagination: false,
    });

    return NextResponse.json({
      items: result.docs.map((doc) => ({
        id: String(doc.id),
        page: doc.page ?? "faq",
        category: doc.category,
        question: doc.question,
        answer: doc.answer,
      })),
    });
  } catch (err) {
    console.error("[api/faq]", err);
    return NextResponse.json({ items: [] }, { status: 200 });
  }
}
