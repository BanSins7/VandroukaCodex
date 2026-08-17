import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const results = [];
const check = (name, condition, detail = "") => {
  results.push({ name, ok: Boolean(condition), detail });
  console.log(`${condition ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
};

const calendar = read("client/src/components/trip-workspace/TripCalendarView.tsx");
const calendarScss = read("client/src/components/trip-workspace/TripCalendarView.module.scss");
const route = read("client/src/components/trip-workspace/TripRouteView.tsx");
const serverSync = read("server/src/trips/routeFromCalendar.ts");
const chat = read("client/src/components/GroupChat.tsx");
const chatScss = read("client/src/components/GroupChat.module.scss");
const tips = read("client/src/components/SmartTips.tsx");
const context = read("client/src/components/groups/GroupContextPanel.tsx");
const profile = read("client/src/components/UserProfile.tsx");
const footer = read("client/src/landing/components/Footer.tsx");
const yandex = read("client/src/components/trip-workspace/YandexTransportMap.tsx");
const calendarApi = read("server/src/trips/routes/calendar.ts");
const landingHeader = read("client/src/landing/components/Header.tsx");
const standaloneLandingHeader = read("server/landing/src/components/Header.tsx");
const onboardingLayout = read("client/src/onboarding/OnboardingLayout.tsx");
const apiClient = read("client/src/lib/apiClient.ts");
const profileScreen = read("client/src/screens/ProfileScreen.tsx");
const authRoutes = read("server/src/auth/routes.ts");
const billingDashboard = read("client/src/components/BillingDashboard.tsx");
const calendarTypes = read("client/src/types/tripCalendar.ts");
const blog = read("client/src/components/Blog.tsx");
const savedPosts = read("client/src/components/SavedPosts.tsx");
const mapView = read("client/src/components/MapView.tsx");
const manifest = JSON.parse(read("client/public/manifest.json"));
const offlinePage = read("client/public/offline.html");

check("calendar: note is removed from the visible event contract",
  !calendarTypes.includes('| "note"') && !calendar.includes('selectedEvent.type === "note"') &&
  !calendar.includes('{ value: "note", labelKey: "tripWorkspace.calendar.types.note" }'));
check("calendar API: note events are hidden and cannot be created",
  calendarApi.includes('hiddenEventIds.has(e.id) || e.type === "note"') &&
  !calendarApi.includes('"fuel", "note", "transport"'));
check("calendar: route action carries exact stop focus",
  calendar.includes('focusStop=${encodeURIComponent(stopId)}') && calendar.includes('routeStopIdFromEvent(selectedEvent, tripId)'));
check("route: focused stop is read and scrolled into view",
  route.includes('searchParams.get("focusStop")') && route.includes('route-stop-${encodeURIComponent(focusedStop.id)}'));
check("route: free-day is filtered out of map stops",
  route.includes('.filter((stop) => stop.type !== "free-day")') && route.includes('stops={routeMapStops}'));
check("route: free-day cannot receive focused map selection",
  route.includes('stop.id === focusStopId && stop.type !== "free-day"'));
check("calendar: selected event time has editor + save flow",
  calendar.includes('handleSaveSelectedEventTime') && calendar.includes('selectedEventTime') && calendarScss.includes('.eventTimeEditor'));
check("calendar/server: edited start_time drives route stop time",
  serverSync.includes('start_time::text AS start_time') && serverSync.includes('parseEventTime(event.lines_json, event.start_time)'));
check("chat: bottom scrolling is scoped to chat container",
  chat.includes('container.scrollTo({ top: container.scrollHeight, behavior })') && !chat.includes('messagesEndRef.current?.scrollIntoView'));
check("chat: Alesya typing starts immediately for mentions",
  chat.includes('const asksAlesya = canTriggerAlesya && AI_GUIDE_MENTION.test(text);') && chat.includes('if (asksAlesya) {\n      handleAlesyaTypingChange(true);'));
check("chat: mobile emoji popup is viewport bounded",
  chatScss.includes('width: min(352px, calc(100vw - 24px));') && chatScss.includes('height: min(435px, 62dvh);'));
check("smart tips: customer-visible actions are wired",
  !tips.includes("TODO:") && tips.includes('onCalendar?: () => void;') && context.includes('onCalendar: () => router.push(tripHref("calendar"))'));
check("group context: map/budget links target current trip workspace",
  context.includes('href={tripHref("route")}') && context.includes('href={tripHref("budget")}'));
check("profile: no editable fields that are silently discarded",
  !profile.includes('editEmail') && !profile.includes('editBio') && profile.includes('readOnly') && profile.includes('disabled'));
check("profile: current route map opens actual active trip route",
  profile.includes('navigate(`/dashboard/trip/${activeTripId}/route`)'));
check("landing footer: legal links are real localized routes",
  footer.includes('platformPageUrl("/privacy"') && footer.includes('platformPageUrl("/terms"') && !footer.includes('href="#"'));
check("map: expected provider fallback does not spam console or probe geocode",
  !yandex.includes('geocode smoke test') && !yandex.includes('console.log("[YandexTransportMap]') && !yandex.includes('console.warn(`[YandexTransportMap]'));
check("landing: BELTRIP header has four-language selector and one account CTA",
  landingHeader.includes("SUPPORTED_LOCALES.map") && landingHeader.includes('id="landing-language"') &&
  landingHeader.includes('t("header.login")') && !landingHeader.includes('header.register'));
check("standalone landing: keeps language selector and one account CTA",
  standaloneLandingHeader.includes("SUPPORTED_LOCALES.map") && standaloneLandingHeader.includes('id="landing-language"') &&
  standaloneLandingHeader.includes("t('header.login')") && !standaloneLandingHeader.includes('header.register'));
check("onboarding: public-facing brand is BELTRIP", onboardingLayout.includes("BELTRIP") && !/Vandrouka|Вандроўка|Вандроука/.test(onboardingLayout));
check("customer network errors contain no developer launch commands", !apiClient.includes("cd server") && !apiClient.includes("npm run dev"));
check("profile: account deletion uses real backend endpoint", profileScreen.includes('api.delete("/auth/me")') && authRoutes.includes('authRouter.delete("/me"'));
check("profile: exported pre-delete filename uses BELTRIP brand", profileScreen.includes('beltrip-before-delete.json'));
check("landing: no placeholder company phone remains", !footer.includes("+375 29 123 45 67"));
check("billing: tester controls are hidden from ordinary customer view",
  billingDashboard.includes("{revealTester && <section") && billingDashboard.includes("tester && revealTester"));

check("chat: mention suggestions are keyboard/click actionable",
  chat.includes('onMouseDown={(event) => event.preventDefault()}') && chat.includes('onClick={() => handleSelectMention(participant.name)}'));
check("blog: customer-facing read-more controls are explicit actions",
  blog.includes('event.stopPropagation();\n                onOpen(post);') &&
  savedPosts.includes('event.stopPropagation();\n                            setOpenPost(post);'));
check("blog: no dead newsletter subscribe control is rendered",
  !blog.includes('className={styles.newsletterBtn}') && !blog.includes('className={styles.newsletterForm}'));
check("map: unavailable transport source is informational, not a dead disabled button",
  mapView.includes('aria-disabled="true"') && !mapView.includes('className={styles.publicTransportAction} disabled'));
check("PWA/offline: BELTRIP brand and live dashboard entry are current",
  manifest.start_url === "/dashboard/trips" && offlinePage.includes('BELTRIP') &&
  !offlinePage.includes('VANDROUKA') && !offlinePage.includes('/dashboard/chat'));
check("PWA: conventional favicon.ico exists",
  fs.existsSync(path.join(root, "client/public/favicon.ico")) && fs.statSync(path.join(root, "client/public/favicon.ico")).size > 0);

for (const locale of ["ru", "en", "be", "zh"]) {
  const dictionary = JSON.parse(read(`client/src/i18n/locales/${locale}/translation.json`));
  check(`i18n ${locale}: calendar time edit keys`,
    Boolean(dictionary?.common?.saving && dictionary?.tripWorkspace?.calendar?.saveTime && dictionary?.tripWorkspace?.calendar?.timeUpdated && dictionary?.tripWorkspace?.calendar?.timeEditHint));
  check(`i18n ${locale}: note absent from calendar create types`,
    dictionary?.tripWorkspace?.calendar?.types?.note === undefined && dictionary?.tripWorkspace?.calendar?.tags?.note === undefined);
  check(`i18n ${locale}: billing customer copy has no mock/sandbox developer jargon`,
    !/mock|sandbox|merchant\/sandbox|production-/i.test(`${dictionary?.billing?.placeholder ?? ""} ${dictionary?.billing?.webpayPending ?? ""}`));
}

const sourceRoots = ["client/src", "server/landing/src"];
const hrefHash = [];
for (const sourceRoot of sourceRoots) {
  const stack = [path.join(root, sourceRoot)];
  while (stack.length) {
    const current = stack.pop();
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const target = path.join(current, entry.name);
      if (entry.isDirectory()) stack.push(target);
      else if (/\.(?:tsx?|jsx?)$/.test(entry.name)) {
        const content = fs.readFileSync(target, "utf8");
        if (/href\s*=\s*["']#["']/.test(content)) hrefHash.push(path.relative(root, target));
      }
    }
  }
}
check("UI: no literal href=# dead links", hrefHash.length === 0, hrefHash.join(", "));

const failed = results.filter((item) => !item.ok);
console.log(`\n${results.length - failed.length}/${results.length} pre-acceptance checks passed`);
if (failed.length) process.exit(1);
