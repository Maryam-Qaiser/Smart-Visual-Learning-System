# SVLS Phase 2 – Typography, tokens and Framer Motion

- Type scale raised: ~130 font-size declarations that were 5-13px are now 11-15px; body copy is 16px.
- New design tokens (`--fs-*`, `--ease-out`, `--radius-*`, `--font-*`) at the end of `src/styles.css`.
- Page transitions: `AnimatePresence` in `Layout.jsx` (fade/slide, scroll resets after exit).
- Scroll reveals: `<Section>` and `<Item>` in `src/components/motion.jsx` (Framer `whileInView` + stagger) replace the manual IntersectionObserver.
- Fixed pre-existing bug: gradient headline words (`<em>`) rendered as solid blocks because a later `background:` shorthand reset `background-clip`.
- New dependency: `framer-motion` (run `npm install`).
