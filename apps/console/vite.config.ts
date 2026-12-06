import tailwind from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// O console é servido pela API em /console (mesma origem). No `pnpm dev` ele roda no Vite e fala
// com a API em VITE_API_URL (padrão http://localhost:3000; o CORS aberto só vale no APP_ENV=local).
export default defineConfig({
  base: "/console/",
  plugins: [react(), tailwind()],
  server: { port: 5173 },
  test: {
    environment: "jsdom",
    setupFiles: ["tests/preparar.ts"],
    css: false,
  },
});
