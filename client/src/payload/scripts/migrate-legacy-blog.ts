import nextEnv from "@next/env";
import { getPayload } from "payload";
import { Pool } from "pg";

nextEnv.loadEnvConfig(process.cwd());

type LegacyPost = {
  status: "pending" | "approved" | "rejected";
  featured: boolean;
  category: string;
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  cover_image: string;
  tags: unknown;
  submitted_by_id: string;
  submitted_by_name: string;
  submitted_by_email: string;
  author_role: string;
  reading_time: number;
  published_at: Date | null;
  rejection_reason: string | null;
};

function tagText(value: unknown): string {
  return Array.isArray(value) ? value.map(String).filter(Boolean).join(", ") : String(value ?? "");
}

async function main() {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) throw new Error("DATABASE_URL is required");

  const pool = new Pool({ connectionString });
  try {
    const exists = await pool.query<{ name: string | null }>("SELECT to_regclass('public.blog_posts')::text AS name");
    if (!exists.rows[0]?.name) {
      console.log("Legacy public.blog_posts does not exist; nothing to migrate.");
      return;
    }

    const { default: config } = await import("../payload.config");
    const payload = await getPayload({ config });
    const legacy = await pool.query<LegacyPost>(
      `SELECT status, featured, category, title, slug, excerpt, content, cover_image, tags,
              submitted_by_id, submitted_by_name, submitted_by_email, author_role,
              reading_time, published_at, rejection_reason
       FROM public.blog_posts
       ORDER BY id`,
    );

    let inserted = 0;
    let skipped = 0;
    for (const post of legacy.rows) {
      const existing = await payload.find({
        collection: "blog-posts",
        overrideAccess: true,
        where: { slug: { equals: post.slug } },
        limit: 1,
      });
      if (existing.totalDocs > 0) {
        skipped += 1;
        continue;
      }

      await payload.create({
        collection: "blog-posts",
        overrideAccess: true,
        data: {
          status: post.status,
          source_locale: "ru",
          featured: post.featured,
          category: post.category as "routes" | "tips" | "culture" | "nature" | "food" | "history",
          title: post.title,
          slug: post.slug,
          excerpt: post.excerpt,
          content: post.content,
          cover_image: post.cover_image,
          tags: tagText(post.tags),
          submitted_by_id: post.submitted_by_id,
          submitted_by_name: post.submitted_by_name,
          submitted_by_email: post.submitted_by_email,
          author_role: post.author_role,
          reading_time: post.reading_time,
          published_at: post.published_at?.toISOString() ?? null,
          rejection_reason: post.rejection_reason ?? undefined,
        },
      });
      inserted += 1;
    }

    console.log(`Legacy blog migration complete: inserted=${inserted}, skipped=${skipped}, source preserved.`);
  } finally {
    await pool.end();
  }
}

main().then(() => process.exit(0)).catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
