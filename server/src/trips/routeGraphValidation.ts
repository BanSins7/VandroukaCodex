/** Pure validation for full route replacement submissions.
 * Never let a route leg reference a stop from another trip (or an absent stop).
 * This runs before the first mutation, independently of PostgreSQL foreign keys.
 */
export type RouteGraphSubmission = {
  stops: ReadonlyArray<{ id?: string }>;
  legs: ReadonlyArray<{
    from_stop_id?: string;
    fromStopId?: string;
    to_stop_id?: string;
    toStopId?: string;
  }>;
};

export type RouteGraphIssue = { path: Array<string | number>; code: string };

export function routeGraphIssues(route: RouteGraphSubmission): RouteGraphIssue[] {
  const issues: RouteGraphIssue[] = [];
  const stopIds = new Set<string>();
  for (const [index, stop] of route.stops.entries()) {
    const key = stop.id ?? `stop-${index}`;
    if (!key.trim() || stopIds.has(key)) {
      issues.push({ path: ["stops", index, "id"], code: "ROUTE_DUPLICATE_STOP_ID" });
    }
    stopIds.add(key);
  }
  for (const [index, leg] of route.legs.entries()) {
    const from = leg.from_stop_id ?? leg.fromStopId ?? "";
    const to = leg.to_stop_id ?? leg.toStopId ?? "";
    if (!stopIds.has(from)) {
      issues.push({ path: ["legs", index, "fromStopId"], code: "ROUTE_LEG_FROM_STOP_NOT_IN_ROUTE" });
    }
    if (!stopIds.has(to)) {
      issues.push({ path: ["legs", index, "toStopId"], code: "ROUTE_LEG_TO_STOP_NOT_IN_ROUTE" });
    }
  }
  return issues;
}
