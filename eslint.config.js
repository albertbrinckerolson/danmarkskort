import js from "@eslint/js";
import globals from "globals";

export default [
  { ignores: ["node_modules/", "playwright-report/", "test-results/", "site/vendor/"] },
  js.configs.recommended,
  {
    files: ["site/**/*.js"],
    languageOptions: {
      sourceType: "module",
      globals: { ...globals.browser, google: "readonly", markerClusterer: "readonly" },
    },
  },
  {
    files: ["tests/**/*.{js,mjs}", "scripts/**/*.mjs", "*.config.js"],
    languageOptions: { sourceType: "module", globals: { ...globals.node, ...globals.browser } },
  },
];
