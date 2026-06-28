"use client";

import { Suspense } from "react";
import { SimpleLoginScreen } from "@/components/SimpleLoginScreen";

export function AuthScreenClient() {
  return (
    <Suspense fallback={null}>
      <SimpleLoginScreen />
    </Suspense>
  );
}
