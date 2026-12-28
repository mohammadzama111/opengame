# Iterating from Preview Annotations

Users annotate rendered HTML elements, regions, or slides in the preview (comment pin, region box, or pen markup) and attach those annotations to their turn (for example as an `<attached-preview-comments>` brief or annotated screenshots).

## Scoped revision loop

1. **Inspect attached annotations and current files:** Read every attached preview comment, target element or region description, and the affected files in the active mounted project directory (`/workspace/projects/<projectId>/`). Never create a duplicate project when iterating on an existing deliverable.
2. **Edit only the marked scope:** Modify only the elements, styles, states, regions, or slides identified in the user's annotations unless the user explicitly requested broader changes. Preserve unrelated sections, design tokens, copy locks, and interactions.
3. **Update mounted files in place:** Edit `index.html`, stylesheets, scripts, and local `./assets/` directly inside the active mounted project directory, keeping relative asset paths portable and never mutating read-only reference mounts.
4. **Verify affected changes.** Check each annotation against the edited source. During browser review, exercise affected states and viewports and check for regressions, console/page errors and horizontal overflow.
5. **Present and confirm:** Present the updated artifact to the user and list each addressed annotation cleanly in your reply so the user can verify every change.
