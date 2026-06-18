"use client";

import { SettingsScreen } from "@/screens/SettingsScreen";
import { PageTransition } from "@/components/PageTransition";

export function SettingsScreenClient() {
  return (
    <PageTransition>
      <SettingsScreen />
    </PageTransition>
  );
}
