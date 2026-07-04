import { resolveTransportSegmentAction } from "../src/lib/onboardingTransportLinks";

const segs: Array<[string, string]> = [
  ["Minsk", "Dzerzhinskaya Hill"],
  ["Dzerzhinskaya Hill", "Naliboki Forest"],
  ["Naliboki Forest", "Novogrudok Castle Hill Viewpoint"],
  ["Novogrudok Castle Hill Viewpoint", "Sporovsky Nature Reserve"],
  ["Sporovsky Nature Reserve", "Aquatic Warbler's Country Ecotrail"],
  ["Aquatic Warbler's Country Ecotrail", "Zvanets Nature Reserve"],
];

for (const mode of ["bus", "train", "car"] as const) {
  console.log(`\n=== mode=${mode} ===`);
  for (const [from, to] of segs) {
    const a = resolveTransportSegmentAction(
      mode,
      from,
      to,
      { startDate: "2026-07-15", endDate: "2026-07-15", departureDate: "2026-07-15", returnDate: null, flexibleDates: false },
      "en",
    );
    console.log(JSON.stringify({
      title: a.displayTitle,
      type: a.actionType,
      provider: a.actionProvider ?? "none",
      url: a.actionUrl,
      secondary: a.secondaryActionUrl ?? null,
      subtitleKey: a.displaySubtitleKey,
      fromHub: a.fromBusHubTitle,
      toHub: a.toBusHubTitle,
      fromCode: a.fromStationCode ?? null,
      toCode: a.toStationCode ?? null,
      reason: a.actionReasonKey,
      fallback: a.actionReasonFallback,
      valid: a.isValidPrimaryAction,
    }));
  }
}
