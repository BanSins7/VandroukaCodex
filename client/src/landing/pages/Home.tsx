import dynamic from "next/dynamic";
import { Suspense } from "react";
import Hero from "../components/Hero";
import Section2 from "../components/Section2";
import Section3 from "../components/Section3";
import Footer from "../components/Footer";

// Below the first screen, and they carry the whole event calendar and the journal.
const EventsSection = dynamic(() => import("../components/EventsSection"));
const JournalSection = dynamic(() => import("../components/JournalSection"));

export default function Home() {
  return (
    <main data-beltrip-page="home">
      <Hero />
      {/* The menu and the first screen react to clicks without waiting for these parts. */}
      <Suspense>
        <Section2 />
      </Suspense>
      <Section3 />
      <Suspense>
        <EventsSection />
      </Suspense>
      <Suspense>
        <JournalSection />
      </Suspense>
      <Footer />
    </main>
  );
}
