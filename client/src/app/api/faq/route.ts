import { NextResponse } from "next/server";
import { getPayload } from "payload";
import config from "@payload-config";

export async function GET() {
  try {
    const payload = await getPayload({ config });
    const result = await payload.find({
      collection: "faq-items",
      sort: "position",
      limit: 200,
      pagination: false,
    });

    return NextResponse.json({
      items: result.docs.map((doc) => ({
        id: String(doc.id),
        category: doc.category,
        question: doc.question,
        answer: doc.answer,
      })),
    });
  } catch (err) {
    console.error("[api/faq]", err);
    return NextResponse.json({ items: [] }, { status: 500 });
  }
}
