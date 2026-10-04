"use client";

import Header from "./components/Header";
import Journal from "./pages/Journal";
import { LandingFrame } from "./LandingFrame";

export function LandingJournal() {
  return (
    <LandingFrame>
      <Header />
      <Journal />
    </LandingFrame>
  );
}
