import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/node_modules/**",
      "coverage/**",
      "runs/**",
      ".vegapunk/**",
      ".omega/**",
      "web/**",
      "server/**",
      "hooks/**",
      ".claude/**",
      ".satoru/**",
      ".preview/**",
      "nightshift-smoke/**",
      "pixellab/**",
      "refs/**",
      "raw/**",
      "tools/**",
      "scripts/build-*.mjs",
      "scripts/card.mjs",
      "scripts/sync-agents.mjs"
    ]
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }
      ]
    }
  }
);
