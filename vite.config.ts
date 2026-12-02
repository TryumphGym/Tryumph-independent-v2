import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { cloudflare } from "@cloudflare/vite-plugin";

export default defineConfig({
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
      }),
    }),
    tanstackStart(),
    react(),
    tailwindcss(),
  ],
});
