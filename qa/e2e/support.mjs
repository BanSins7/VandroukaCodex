import { test as base, expect } from "@playwright/test";

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost"]);

/**
 * Same as the Playwright `test`, but the page cannot reach the internet: map
 * tiles, fonts and photo hosts get an empty answer, the public route service
 * knows no route. Results then depend only on the code under test.
 */
export const test = base.extend({
  context: async ({ context }, use) => {
    await context.route(
      (url) => /^https?:$/.test(url.protocol) && !LOCAL_HOSTS.has(url.hostname),
      (route) => {
        if (/\/route\/v1\//.test(new URL(route.request().url()).pathname)) {
          return route.fulfill({ json: { code: "NoRoute", routes: [] }, headers: { "access-control-allow-origin": "*" } });
        }
        const type = route.request().resourceType();
        const contentType = type === "script" ? "text/javascript" : type === "stylesheet" ? "text/css" : type === "image" ? "image/svg+xml" : "text/plain";
        const body = type === "image" ? '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>' : "";
        return route.fulfill({ status: 200, contentType, body, headers: { "access-control-allow-origin": "*" } });
      },
    );
    await use(context);
  },
});

export { expect };
