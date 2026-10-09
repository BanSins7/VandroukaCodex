"use client";

/** Black filled/empty stars with 0.1-point fractional precision. */
export function CatalogRatingStars({ rating, className = "" }: { rating: number | null | undefined; className?: string }) {
  if (rating == null || !Number.isFinite(rating) || rating <= 0 || rating > 5) return null;
  const value = Math.round(rating * 10) / 10;
  const percent = `${value / 5 * 100}%`;
  return <span className={className} aria-label={`Рейтинг ${value.toFixed(1)} из 5`} style={{ display: "inline-flex", gap: 7, alignItems: "center", color: "#111827", fontWeight: 700, whiteSpace: "nowrap", background: "#fff", border: "1px solid #e5e7eb", padding: "5px 9px", borderRadius: 9 }}>
    <span aria-hidden="true" style={{ display: "inline-block", position: "relative", fontSize: 19, lineHeight: 1, letterSpacing: 1 }}>
      <span>☆☆☆☆☆</span>
      <span style={{ position: "absolute", left: 0, top: 0, width: percent, whiteSpace: "nowrap", overflow: "hidden", color: "#111827" }}>★★★★★</span>
    </span>
    <span style={{ fontVariantNumeric: "tabular-nums", fontSize: 14 }}>{value.toFixed(1)} / 5</span>
  </span>;
}
