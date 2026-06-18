import { NextRequest, NextResponse } from "next/server";
import { getPayload } from "payload";
import config from "@payload-config";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;
    const payload = await getPayload({ config });
    const result = await payload.find({
      collection: "pages",
      where: { slug: { equals: slug } },
      limit: 1,
    });

    if (!result.docs.length) {
      return NextResponse.json({ page: null }, { status: 404 });
    }

    return NextResponse.json({ page: result.docs[0] });
  } catch (err) {
    console.error("[api/pages/[slug]]", err);
    return NextResponse.json({ page: null }, { status: 500 });
  }
}
