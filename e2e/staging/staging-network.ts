import type { BrowserContext } from "@playwright/test";

export async function restrictStagingNetwork(
  context: BrowserContext,
  appOrigin: string,
  databaseOrigin: string,
) {
  await context.route("**/*", async (route) => {
    const { origin } = new URL(route.request().url());
    if (origin !== appOrigin && origin !== databaseOrigin) return route.abort();
    if (!process.env["TRYUMPH_STAGING_PROXY"]) return route.continue();
    try {
      // In a proxy environment use the TLS-verified Node transport. Keep
      // redirects out of this fetch so credentials stay on the approved origins.
      return await route.fulfill({ response: await route.fetch({ maxRedirects: 0 }) });
    } catch {
      return route.abort().catch(() => {});
    }
  });
}
