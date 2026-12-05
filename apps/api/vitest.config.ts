import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    // os testes de integracao compartilham o banco botoeira_teste
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});
