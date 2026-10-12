import Hero from "../components/Hero";
import Section2 from "../components/Section2";
import Section3 from "../components/Section3";
import EventsSection from "../components/EventsSection";
import JournalSection from "../components/JournalSection";
import Footer from "../components/Footer";

export default function Home() {
  return (
    <main data-beltrip-page="home">
      <Hero />
      <Section2 />
      <Section3 />
      <EventsSection />
      <JournalSection />
      <Footer />
    </main>
  );
}
