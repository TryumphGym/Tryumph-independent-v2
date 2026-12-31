import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { cloudflare } from "@cloudflare/vite-plugin";

import { checkPublicBuildEnv } from "./scripts/check-public-build-env.ts";

export default defineConfig(({ mode }) => {
  checkPublicBuildEnv(loadEnv(mode, process.cwd(), "VITE_"));

  return {
    resolve: {
      alias: {
        "@": fileURLToPath(new URL("./src", import.meta.url)),
      },
    },
    plugins: [
      cloudflare({
        viteEnvironment: { name: "ssr" },
        ...(process.env["TRYUMPH_LOCAL_QA"] === "1" && {
          configPath: "wrangler.qa.jsonc",
          ...(process.env["STRIPE_NEW_COLLECTION_PAUSED"] === "true" && {
            config: (config) => ({
              vars: { ...config.vars, STRIPE_NEW_COLLECTION_PAUSED: "true" },
            }),
          }),
        }),
      }),
      tanstackStart(),
      react(),
      tailwindcss(),
    ],
  };
});
