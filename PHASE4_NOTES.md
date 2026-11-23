# SVLS Phase 4 – Signature interactions + WebGL consolidation

## Interactions
- Concept map: SVG connector lines (measured from the real DOM nodes, so they follow any width and the "Simplify wording" toggle) draw in on scroll; glowing pulses travel along them; the selected condition's line lights up cyan. Center ellipse enlarged so its subtitle no longer overflows.
- Flashcards: real 3D flip (two faces, rotateY, backface hidden). Navigating while flipped turns the card back first, so the next answer never flashes.
- Quiz: correct answer pulses green with a check, wrong answer shakes with an X, feedback text slides in, questions slide between each other, progress bar eases, and a "N in a row" streak badge appears from 2 correct in a row.

## WebGL
- `components/glHub.js`: ONE shared WebGLRenderer for the whole app. Each scene gets a lightweight view renderer (same API: setSize/render/dispose) that renders into the shared context and copies pixels into its own 2D canvas.
- `components/useNearViewport.js`: scenes only run (and only register) while within ~350px of the viewport.
- Measured live WebGL contexts per page (headless Chrome): 2 -> 1 on every route. The shared context is released 4s after the last scene unmounts.
