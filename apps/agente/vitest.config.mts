// Testes dos módulos puros (src/logica): rodam no Node, sem React Native. O comportamento das
// telas fica coberto pelo E2E no build web.
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { include: ["src/**/*.test.ts"], environment: "node" },
});
