"use client";

import { PageTransition } from "@/components/PageTransition";
import { SavedPosts } from "@/components/SavedPosts";

export function SavedScreenClient() {
  return (
    <PageTransition>
      <SavedPosts />
    </PageTransition>
  );
}
