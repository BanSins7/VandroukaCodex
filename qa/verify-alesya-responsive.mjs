import fs from "node:fs";
const read = path => fs.readFileSync(path,"utf8");
const w=read("client/src/components/alesya/AlesyaWidget.tsx");
const ws=read("client/src/components/alesya/AlesyaWidget.module.scss");
const cards=read("client/src/components/trip-workspace/chat/AlesyaMessageCards.module.scss");
const tests=[
 ["dialog is focus-managed only when not embedded", w.includes("open: open && !embedded") && w.includes("containerRef: panelRef")],
 ["embedded assistant remains region, floating assistant is a dialog", w.includes('role={embedded ? "region" : "dialog"}') && w.includes("aria-modal={!embedded ? true : undefined}")],
 ["floating assistant tracks visual viewport keyboard inset", w.includes('viewport?.addEventListener("resize", update)') && w.includes("--alesya-keyboard-inset")],
 ["unmounted assistants remove the viewport listeners", w.includes('viewport?.removeEventListener("resize", update)')],
 ["conversation messages use a labelled live log", w.includes('role="log"') && w.includes('aria-live="polite"')],
 ["visible AI errors announce role alert", w.includes('role="alert">{error}')],
 ["history read position is preserved", w.includes("scrollPinnedRef.current") && w.includes("if (!firstOpen && !scrollPinnedRef.current) return")],
 ["quick prompt and manual submit bring latest response into view", (w.match(/scrollPinnedRef.current = true/g)??[]).length>=2],
 ["mobile keyboard uses send action", w.includes('enterKeyHint="send"')],
 ["assistant does not force close on Escape over an unrelated overlay", !w.includes('window.addEventListener("keydown", onKeyDown)')],
 ["mobile assistant input prevents Safari zoom", ws.includes(".inputRow input { min-width: 0; min-height: 44px; max-width: 100%; font-size: 16px; }")],
 ["send button uses touch-sized 44px target", ws.includes(".inputRow button { flex: 0 0 44px; min-width: 44px; width: 44px; height: 44px; }")],
 ["mobile assistant sheet accounts for visual viewport", ws.includes("bottom: var(--alesya-keyboard-inset, 0px);") && ws.includes("height: min(640px, calc(100dvh - var(--alesya-keyboard-inset")],
 ["embedded assistant is not forced into a fixed sheet", ws.includes(".rootEmbedded .panelEmbedded { position: relative;")],
 ["assistant prompts are locally horizontally scrollable", ws.includes("scroll-snap-type: x proximity") && ws.includes(".quickBtn, .chipBtn { min-height: 44px;")],
 ["assistant long text and markdown tables fit", ws.includes(".messageContent pre, .messageContent table { overflow-x: auto;")],
 ["assistant supports reduced motion", ws.includes("@media (prefers-reduced-motion: reduce)")],
 ["assistant paywall text remains readable", read("client/src/components/trip-workspace/TripAlesyaAssistant.module.scss").includes(".paywallCard { overflow-wrap: anywhere; }")],
 ["assistant page header scales for tablet", read("client/src/components/trip-workspace/TripAssistantView.module.scss").includes("@media (max-width: 1024px)")],
 ["hotel options stay scrollable in chat card", cards.includes(".hotelGrid {") && cards.includes("scroll-snap-type: x proximity;")],
 ["source links and widget buttons are touch sized", cards.includes(".sourcesLink { min-height: 44px;") && cards.includes(".hotelCard, .activityCard, .voteOption, .budgetRow, .quickCard {")],
 ["budget card totals wrap at 360px", cards.includes(".budgetRow {") && cards.includes(".budgetShare { grid-column: 1 / -1;")],
 ["activity cards are single column on small screens", cards.includes(".activityGrid, .quickGrid { grid-template-columns: minmax(0, 1fr); }")],
 ["recommendations preserve action API and no map edits", read("client/src/components/trip-workspace/chat/AlesyaMessageCards.tsx").includes("onAction") && read("client/src/components/trip-workspace/TripAlesyaAssistant.tsx").includes("fetchTripSectionAlesyaReply")],
];
let failed=0;for(const [name,ok] of tests){console.log((ok?"PASS ":"FAIL ")+name);if(!ok)failed++;}
if(failed)process.exit(1);
console.log("Alesya responsive source contracts: "+tests.length+" passed");
