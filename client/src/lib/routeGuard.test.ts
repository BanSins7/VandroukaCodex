import test from "node:test";
import assert from "node:assert/strict";
import { extractRequestedCities, guardDirectCityRoute } from "./routeGuard";

test("extracts Minsk and Brest from a terse route request", () => {
  assert.deepEqual(
    extractRequestedCities("маршрут минск брест").map((city) => city.name),
    ["Минск", "Брест"]
  );
});

test("removes unrelated and intermediate cities from a direct Minsk-Brest request", () => {
  const result = guardDirectCityRoute("Построй маршрут Минск Брест", [
    { name: "Минск", coordinates: [53.9006, 27.5590] as [number, number] },
    { name: "Несвиж", coordinates: [53.2228, 26.6889] as [number, number] },
    { name: "Витебск", coordinates: [55.1904, 30.2049] as [number, number] },
    { name: "Брестская крепость", coordinates: [52.0847, 23.6565] as [number, number] },
  ]);

  assert.equal(result.destination, "Минск → Брест");
  assert.deepEqual(result.points.map((point) => point.name), ["Минск", "Брестская крепость"]);
});
