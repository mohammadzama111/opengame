# Export and Scoped Iteration

## Exporting deck deliverables (`.pptx`, `.pdf`, `.png`)

Use the host's available export flow only for requested formats. For a portable HTML snapshot, include local styles, scripts and images. Never share a sandbox path as a download link.

If a format is unavailable, present the HTML deck as partial source delivery and explain what remains unavailable. A preview alone does not establish that an export exists.

## Verifying exported deliverables

Before sharing an exported file:

- **`.pptx` verification:** Confirm exact 16:9 slide dimensions, exact slide count matching the HTML deck's `.slide` elements, non-empty rendered slides without clipped or overlapping text, and speaker-notes coverage matching the deck's `#speaker-notes` JSON array or `<aside class="notes">` elements.
- **`.pdf` / `.png` verification:** Confirm expected page/image count, non-zero file size, 16:9 framing, crisp typography, and loaded imagery with no broken elements.

## In-place iteration and preview annotations

- For follow-up edits (theme swaps, slide additions or removals, copy revisions, or turn-attached preview comments), edit the existing mounted deck project (`/workspace/projects/<projectId>/`) in place — never create a duplicate project.
- Scope edits strictly to the requested or annotated slides; preserve untouched slides, shared palette/typography tokens, relative `./assets/` paths, and the `od:slide` / `od:deck-ready` deck protocol handlers.
- Follow the deck Skill's verification steps for the affected slides and any shared navigation or style changes. Regenerate and verify requested exports when supported. Present the updated project and summarize the addressed feedback.
