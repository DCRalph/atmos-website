// The style guide's colour guard (docs/style-guide.html, sections 01 and 09).
// It matches class strings wherever they live (className, cn(), cva()), so it
// catches raw Tailwind palette colours, `dark:` colour fixes and hex in
// classes. Files that predate the guide are listed in
// scripts/legacy-colour-files.json; that list only ever shrinks.

import legacyColourFiles from "./scripts/legacy-colour-files.json" with { type: "json" };

/** The legacy list as `ignores` globs: route folders like `(auth)` and
 *  `[token]` are glob syntax, so they are escaped to match literally. */
export const legacyColourIgnores = legacyColourFiles.map((file) =>
  file.replace(/[()[\]{}*?!]/g, "\\$&"),
);

const PALETTE =
  "red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone";
const RAW = `/\\b(text|bg|border|ring|fill|stroke|from|via|to|outline|divide|decoration|shadow)-(${PALETTE})-\\d{2,3}\\b/`;
const DARK_FIX = "/\\bdark:(text|bg|border|ring|fill)-/";
const HEX = "/-\\[#[0-9a-fA-F]{3,8}\\]/";

const MESSAGE = "Use a colour token. See docs/style-guide.html";

export const colourRules = [
  { selector: `Literal[value=${RAW}]`, message: MESSAGE },
  { selector: `TemplateElement[value.raw=${RAW}]`, message: MESSAGE },
  {
    selector: `:matches(Literal[value=${DARK_FIX}], TemplateElement[value.raw=${DARK_FIX}])`,
    message: "No dark: colour fixes. Add a token. See docs/style-guide.html",
  },
  {
    selector: `:matches(Literal[value=${HEX}], TemplateElement[value.raw=${HEX}])`,
    message: "No hex in classes. Use a token. See docs/style-guide.html",
  },
];
