import { resolveBusTransportNode } from "../src/lib/transportNodeResolver";

const tests = [
  "Dzerzhinskaya Hill",
  "Dzerzhinskaya Hill Viewpoint",
  "Dzerzhinskaya Hill View Point",
  "Naliboki Forest",
  "Novogrudok Castle Hill Viewpoint",
  "Novogrudok Castle",
  "Sporovsky Nature Reserve",
  "Sporovo Meadows",
  "Zvanets Nature Reserve",
  "Aquatic Warbler's Country Ecotrail",
  "Aquatic Warblers Country Ecotrail",
  "Warbler Ecotrail",
  "Brest Fortress",
  "Mir Castle",
  "Minsk",
  "Brest",
  "Belarusian State Museum of the Great Patriotic War",
  "National Art Museum of the Republic of Belarus",
];

for (const t of tests) {
  const n = resolveBusTransportNode(t);
  console.log(
    `${t.padEnd(50)} -> city=${n.city ?? "?"} conf=${n.confidence} bus=${n.canQueryYandexBus} nearest=${n.isNearestHubMapping ?? false} warn=${n.warning ?? ""}`,
  );
}
