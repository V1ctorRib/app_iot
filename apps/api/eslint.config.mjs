import { baseConfig } from "@botoeira/config/eslint";
import globals from "globals";
import { defineConfig } from "eslint/config";

export default defineConfig([
  ...baseConfig,
  { files: ["**/*.ts"], languageOptions: { globals: globals.node } },
]);
