import "../src/env.js";
import { searchKnowledge } from "../src/rag/search.js";

const queries = process.argv.slice(2).length
  ? [process.argv.slice(2).join(" ")]
  : [
      "Физкультурно-оздоровительный комплекс Техас Бобруйск",
      "троецкое предместье",
      "тихое красивое место у воды для отдыха вдвоём",
    ];

async function main() {
  let totalHits = 0;
  for (const text of queries) {
    const hits = await searchKnowledge(text, { inferFilters: false });
    totalHits += hits.length;
    console.log(`\n[rag-search] ${text}`);
    hits.slice(0, 6).forEach((hit, index) => {
      console.log(`${index + 1}. ${hit.source} score=${hit.score.toFixed(4)} :: ${hit.title}`);
    });
  }
  if (totalHits === 0) throw new Error("pgvector RAG search returned no hits");
  console.log(`\n[rag-search] PASS queries=${queries.length} hits=${totalHits}`);
}

main().then(() => process.exit(0)).catch((error) => {
  console.error("[rag-search] FAIL", error);
  process.exit(1);
});
