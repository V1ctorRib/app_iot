import { baseConfig } from "@botoeira/config/eslint";
import globals from "globals";
import { defineConfig } from "eslint/config";

export default defineConfig([
  ...baseConfig,
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    // O Metro carrega imagens e sons com require(); é o jeito do Expo.
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
]);
