import { baseConfig } from "@botoeira/config/eslint";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";

export default [
  ...baseConfig,
  {
    files: ["src/**/*.{ts,tsx}", "tests/**/*.{ts,tsx}"],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ["src/**/*.tsx"],
    plugins: { "react-hooks": reactHooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
    },
  },
  {
    // Aderência ao design system: cor só por token (classe do Base Nuvem ou do Tailwind).
    files: ["src/**/*.tsx"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "Literal[value=/#[0-9a-fA-F]{3,8}\\b/]",
          message: "Use um token do design system (classe ou var(--bn-*)), não uma cor solta.",
        },
      ],
    },
  },
];
