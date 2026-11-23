# SVLS Phase 3 – Counters, rings, bento home

- `CountUp` (components/CountUp.jsx): numbers count up when scrolled into view (dashboard stats, every page-hero stat). Non-numeric values render as-is.
- `ProgressRing` / `GrowBar` (components/ProgressRing.jsx): SVG ring draws itself (dashboard 78% / 86%, quiz result score, home analytics card); bars grow from 0 (dashboard topics, library cards).
- Bento home (components/Bento.jsx): six cards with animated mini-visuals and a cursor-following spotlight + border glow; each links to its tool. Replaces the old 3-item strip and its WebGL canvas (one fewer WebGL context on the home page).
- Fixed pre-existing bug: library progress bars all rendered the same length (flex:1 overrode the width); they now reflect 68/82/54/91%.
