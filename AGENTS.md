<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## UI and styling

Read `docs/style-guide.html` (v1.1) before any UI work. It is the source of truth for surfaces, tokens, glass, type, shared components, theme wiring and the user menu. Much of the code predates it; the guide's rollout section lists what still needs to move.

Core rules:

- Colour comes from tokens only (`bg-background`, `text-muted-foreground`, `text-success`, `bg-admin-accent`). No raw palette classes (`text-zinc-500`), no hex in classes, no `dark:` colour fixes. Missing a colour? Add a token to `globals.css` with light and dark values that pass 4.5:1.
- Literal white and black only on always-dark surfaces: the public site (`.site`), door scanner and live screen.
- Use shared components before writing markup (`AdminSection`, `DataTable`, `StatTile`, `DetailRow`, `Segmented`). The guide's registry lists what exists and what is planned.
- Glass is four tiers and nothing else: raised (`shadow-glass`, `shadow-glass-sm`, `bg-sheen`, `bg-sheen-fill` on fills, `bg-sheen-soft` on tints), panel (`shadow-glass-panel`; menus, dialogs and toasts are `bg-popover bg-sheen shadow-float`), recessed (`fieldClass` from `components/ui/field.tsx` for every typed control), frosted (`frost`, sticky bars only). Flat things rest flat and lift with `hover:glass-hover` (or `focus:` / `data-[selected=true]:`); already-raised buttons use `hover:glass-lift`. Selected controls (checkbox, radio, switch, calendar day) are lit lime. No ad hoc `shadow-*`. Never frost over photos in product UI.
- Archivo for product UI. Orbitron and Anybody only inside `.site`.
- Lime marks state (active, live, progress, revenue), not chrome. Primary buttons stay neutral.
- Light and dark get equal care. Work tools and the dashboard support both, dark by default; site, tickets, auth, door and live screen are dark only.
- One user menu everywhere, same items and order (guide section 07).
- No looping animation (pulse, shimmer, spinners that never stop). State changes ease once instead, like the sidebar's active item fading in over 200ms, and respect reduced motion. Status never relies on colour alone. Copy is short. No em dashes.
