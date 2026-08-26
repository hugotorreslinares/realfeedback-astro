// @ts-check
import { defineConfig } from "astro/config";
import vercel from "@astrojs/vercel";
import tailwindcss from "@tailwindcss/vite";

// https://astro.build/config
export default defineConfig({
  // Las páginas se prerenderizan; solo /api/* corre bajo demanda
  // (cada endpoint declara `export const prerender = false`).
  output: "static",
  adapter: vercel({
    webAnalytics: { enabled: false },
    imageService: true,
  }),
  vite: {
    plugins: [tailwindcss()],
  },
});
