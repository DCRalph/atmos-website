// Only the style guide's colour guard, without type information, so CI can
// run it in seconds over the whole app. The same rule is in eslint.config.js
// for editors and `bun run lint`.
import tseslint from "typescript-eslint";

import { colourRules, legacyColourIgnores } from "./eslint.colour-rules.js";

export default tseslint.config({
  files: ["src/**/*.ts", "src/**/*.tsx"],
  ignores: legacyColourIgnores,
  languageOptions: { parser: tseslint.parser },
  linterOptions: { reportUnusedDisableDirectives: "off" },
  rules: { "no-restricted-syntax": ["error", ...colourRules] },
});
