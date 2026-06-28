import { query, queryOne } from "../db.js";

const ARTICLES = [
  {
    id: "eco-resorts",
    tag: "Sustainability",
    title: "Top 5 Eco-Friendly Resorts for Conscious Travelers",
    summary:
      "Experience luxury without the footprint. These sustainable havens offer comfort, local food, and low-impact stays.",
    image:
      "https://images.unsplash.com/photo-1571896349842-33c89424de2d?auto=format&fit=crop&w=1000&q=85",
    publishedAtHoursAgo: 2,
    position: 40,
    body: [
      "Eco travel works best when comfort and responsibility feel like one decision. Choose places that publish energy, waste, and local hiring practices.",
      "Look for refill stations, regional menus, walkable locations, and clear transport options. Small details reduce trip friction and keep plans realistic.",
      "Before booking, ask whether activities support local guides. Best resorts connect you to nearby culture instead of hiding you from it.",
    ],
  },
  {
    id: "tokyo-cafes",
    tag: "Food & Drink",
    title: "Tokyo's Newest Hidden Cafes Worth Planning Around",
    summary:
      "From tucked-away alleyways to unmarked doors, discover quiet coffee stops with strong design and better pacing.",
    image:
      "https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=1000&q=85",
    publishedAtHoursAgo: 5,
    position: 30,
    body: [
      "Hidden cafes are useful anchor points for long city days. They give groups a natural rest, a bathroom stop, and a place to adjust the route.",
      "Save cafes by neighborhood, not popularity. Tokyo rewards short walks and precise timing more than chasing one viral address across town.",
      "For group trips, add one flexible cafe slot per day. It keeps energy high without turning food into another stressful reservation.",
    ],
  },
  {
    id: "northern-lights",
    tag: "Adventure",
    title: "Ultimate Guide to Northern Lights Timing",
    summary:
      "Everything you need to know to catch aurora: season, skies, backup plans, and warm-route logistics.",
    image:
      "https://images.unsplash.com/photo-1483347756197-71ef80e95f73?auto=format&fit=crop&w=1000&q=85",
    publishedAtHoursAgo: 24,
    position: 20,
    body: [
      "Aurora trips need patience. Plan three nights minimum, keep evenings open, and avoid packing daytime routes too tightly.",
      "Cloud cover matters as much as solar activity. Track multiple viewing spots so drivers can move safely when weather shifts.",
      "Warm layers, snacks, offline maps, and a known return route turn a cold wait into a good story instead of group misery.",
    ],
  },
  {
    id: "europe-budget",
    tag: "Tips",
    title: "How to Travel Europe on a Practical Budget",
    summary:
      "Expert tips on cheap flights, affordable stays, regional trains, and avoiding small costs that silently stack.",
    image:
      "https://images.unsplash.com/photo-1529154036614-a60975f5c760?auto=format&fit=crop&w=1000&q=85",
    publishedAtHoursAgo: 48,
    position: 10,
    body: [
      "Budget travel starts with route shape. Fewer bases and smarter transfers usually save more than one lucky hotel deal.",
      "Use price alerts, but protect arrival time. A cheap flight that lands after public transport closes can become expensive fast.",
      "Track shared costs daily. Small balances are easy to settle; forgotten group expenses create tension at trip end.",
    ],
  },
] as const;

export async function seedNewsArticles(): Promise<void> {
  const existing = await queryOne<{ count: string }>(
    "SELECT COUNT(*)::text AS count FROM news_articles"
  );
  if (Number(existing?.count ?? 0) > 0) return;

  for (const article of ARTICLES) {
    await query(
      `INSERT INTO news_articles (id, tag, title, summary, body_json, image, published_at, position)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, now() - ($7 || ' hours')::interval, $8)`,
      [
        article.id,
        article.tag,
        article.title,
        article.summary,
        JSON.stringify(article.body),
        article.image,
        String(article.publishedAtHoursAgo),
        article.position,
      ]
    );
  }
  console.log(`[seed] news articles seeded (${ARTICLES.length})`);
}
