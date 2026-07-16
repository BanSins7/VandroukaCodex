"use client";

import Header from "./components/Header";
import Home from "./pages/Home";
import { LandingFrame } from "./LandingFrame";

export function LandingHome() {
  return (
    <LandingFrame>
      <Header />
      <Home />
    </LandingFrame>
  );
}
