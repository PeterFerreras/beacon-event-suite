# Design QA — CIAMI option 1

**Final result: blocked**

## Reference

- Official CIAMI 2026 poster supplied by the user, 1036 × 1600 PNG.
- Approved design: desktop 40/60 poster-and-form split; compact poster-first mobile stack.

## Static verification completed

- Poster asset retains the original dimensions and aspect ratio.
- Desktop uses a 2fr/3fr split and `object-contain` for the poster.
- Mobile keeps the full poster visible with a bounded initial height.
- Mobile provides a keyboard-accessible link to open the full-resolution poster and a textual equivalent for its essential date, price, and scholarship information.
- Dynamic event copy has long-text wrapping.
- Eight registration fields, descriptions, dependent location behavior, errors, submission, focus management, QR pass, and pass link remain in the route.
- TypeScript, standard production build, MonsterASP build, and whitespace checks pass.

## Blocker

The Codex in-app browser cannot reach the local loopback Vite server, and Windows browser control stopped because it could not safely establish the current browser URL. A same-viewport implementation screenshot could not be captured, so direct visual comparison against the poster and live interaction QA are not complete.

## Manual checks required

- Desktop poster size and sticky behavior.
- Mobile first-form-control reachability after the poster.
- Keyboard focus order and visible focus.
- Province/sector interaction and live submit-to-QR flow.

