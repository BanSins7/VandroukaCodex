import { ImageResponse } from "next/og";

export const runtime = "edge";
export const alt = "Vandrouka - Belarus Travel Planner";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: 72,
          background: "#f8fafc",
          color: "#0f172a",
          fontFamily: "Arial",
        }}
      >
        <div style={{ fontSize: 34, color: "#2563eb", marginBottom: 24 }}>
          Vandrouka
        </div>
        <div style={{ fontSize: 74, fontWeight: 800, lineHeight: 1.05, maxWidth: 900 }}>
          Belarus Travel Planner
        </div>
        <div style={{ fontSize: 30, color: "#475569", marginTop: 28, maxWidth: 940 }}>
          AI routes, maps, budgets and group planning for trips around Belarus.
        </div>
      </div>
    ),
    size
  );
}

