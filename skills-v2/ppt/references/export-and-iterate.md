# Export and Scoped Iteration

## Exporting deck deliverables (`.pptx`, `.pdf`, `.png`)

Export only on explicit request through a flow the host supports for this project. Use path-safe filenames and preserve valid Unicode. For a requested portable HTML snapshot, inline local styles, scripts and images.

If the format is unavailable or export fails, present the HTML project as partial delivery and explain the limitation. Only share an export once the file is verified and the host makes it available for download.

## Verifying exported deliverables

Before sharing an exported file:

- **`.pptx` verification:** Confirm exact 16:9 slide dimensions, exact slide count matching the HTML deck's `.slide` elements, non-empty rendered slides without clipped or overlapping text, and speaker-notes coverage matching the deck's `#speaker-notes` JSON array or `<aside class="notes">` elements.
- **`.pdf` / `.png` verification:** Confirm one page or image per slide, non-zero file size, 16:9 framing, full-resolution PNGs (`1920×1080`), crisp typography, no clipping and loaded imagery with no broken elements.

## In-place iteration and preview annotations

- For follow-up edits (theme swaps, slide additions or removals, copy revisions, or turn-attached preview comments), edit the existing mounted deck project (`/workspace/projects/<projectId>/`) in place — never create a duplicate project.
- Scope edits strictly to the requested or annotated slides; preserve untouched slides, shared palette/typography tokens, relative `./assets/` paths, and the `od:slide` / `od:deck-ready` deck protocol handlers.
- Follow the Skill's verification step for the updated deck, including the affected slides. For a requested export, repeat the export and verification above on the new revision. Present the updated artifact and summarize which feedback points were addressed.
