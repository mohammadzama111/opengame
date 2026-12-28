# Mobile App Scenario

Design interactive iOS and Android mobile application prototypes as self-contained HTML/CSS/JS, previewed by default in a **390 × 844** mobile viewport inside OpenDesign Studio.

## Guidelines
- Design mobile-first for `390px` width with safe-area top/bottom spacing (`padding-top: 48px`, `padding-bottom: 84px`) and comfortable touch targets (`>= 44px`).
- Use clear mobile navigation patterns: compact top bar, scrollable card/list body, and a fixed bottom tab bar (`3–5` destinations) with interactive tab switching in vanilla JS.
- Keep typography crisp and legible on handheld screens; honor the selected Design System tokens (`tokens.css` / `DESIGN.md`) when attached.
- Edit `index.html` and local `./assets/` in the active mounted project, keeping preview annotations in scope. Follow the Skill's verification step before presenting the update. During browser review, verify interactive flows and touch layout at `390×844` with zero horizontal overflow or console errors.
