import type { Metadata } from "next";
import { createPageMetadata } from "@/lib/seo";
import { LandingHome } from "@/landing/LandingHome";

export const metadata: Metadata = createPageMetadata(
  "/",
  undefined,
  "Vandrouka вЂ” AI-РїР»Р°С‚С„РѕСЂРјР° РґР»СЏ РїР»Р°РЅРёСЂРѕРІР°РЅРёСЏ РїСѓС‚РµС€РµСЃС‚РІРёР№ РїРѕ Р‘РµР»Р°СЂСѓСЃРё. РњР°СЂС€СЂСѓС‚С‹, РєР°СЂС‚Р°, Р±СЋРґР¶РµС‚, РіСЂСѓРїРїС‹ Рё СЌРєСЃРїРѕСЂС‚ СЃ AI-РіРёРґРѕРј."
);

export default function RootPage() {
  return <LandingHome />;
}
