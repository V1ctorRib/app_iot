import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import prettier from "eslint-config-prettier";
import globals from "globals";
import tseslint from "typescript-eslint";

/** Config base dos pacotes TypeScript. Cada app estende e acrescenta o que é dela. */
export const baseConfig = defineConfig([
  globalIgnores(["**/dist/**", "**/node_modules/**", "**/.expo/**", "**/coverage/**"]),
  js.configs.recommended,
  tseslint.configs.recommended,
  prettier,
  { files: ["**/*.{js,mjs,cjs}"], languageOptions: { globals: globals.node } },
  {
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
]);
