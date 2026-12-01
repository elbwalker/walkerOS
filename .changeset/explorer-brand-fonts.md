---
'@walkeros/explorer': patch
---

Geist and Geist Mono are now the design system's fonts for text and code, each
falling back to the system stack. `design/tokens.css` (and so `tailwind.css`)
declares them with `@font-face`, and the package ships the font files with their
SIL Open Font License, so a page that imports the tokens self-hosts them with no
extra import. A page that declared its own Geist `@font-face` rules can drop
them.
