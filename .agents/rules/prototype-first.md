---
trigger: always_on
description: Always create interactive UI prototypes for user approval before making UI or feature changes to DosageCalculator.
---

# Prototype First Before Changes

- Before implementing any UI, layout, theming, or feature changes to this app, **always build an interactive HTML prototype first** (as a user-facing artifact using `generative_ui`) so the user can preview, interact with, and approve the design before any source files are edited.
- Wait for the user to pick or approve a prototype (or request tweaks) before modifying files in `src/` or `public/`.
- Keep the **Search-inspired minimalist aesthetic** (Unit Scale logo, light-weight typography, hairline dividers, and the Cream + Teal ↔ Search Dark + Teal theme toggle) consistent across prototypes and real implementations unless the user explicitly asks to change it.
- Never use em dashes (`—`) anywhere in the UI copy, titles, or placeholders. Use middle dots (`·`), colons, commas, or hyphens (`-`) instead.
