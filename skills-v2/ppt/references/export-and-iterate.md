# Export and Scoped Iteration

## Exporting deck deliverables (`.pptx`, `.pdf`, `.png`)

Export only on explicit request. Use the host's available export and delivery paths. If the format cannot be produced or shared, present the HTML deck as partial delivery and explain what is missing. A sandbox file alone does not establish delivery.

## Verifying exported deliverables

Before sharing an exported file:

- **`.pptx` verification:** Confirm exact 16:9 slide dimensions, exact slide count matching the HTML deck's `.slide` elements, non-empty rendered slides without clipped or overlapping text, and speaker-notes coverage matching the deck's `#speaker-notes` JSON array or `<aside class="notes">` elements.
- **`.pdf` / `.png` verification:** Confirm one page or full-resolution image per requested slide, expected count, non-zero file size, 16:9 framing, crisp typography, no clipping and loaded imagery.
- **Portable HTML:** When requested, verify the standalone file includes its styles, scripts and images.

## In-place iteration and preview annotations

- For follow-up edits (theme swaps, slide additions or removals, copy revisions, or turn-attached preview comments), edit the existing mounted deck project (`/workspace/projects/<projectId>/`) in place — never create a duplicate project.
- Scope edits strictly to the requested or annotated slides; preserve untouched slides, shared palette/typography tokens, relative `./assets/` paths, and the `od:slide` / `od:deck-ready` deck protocol handlers.
- After editing, follow the deck Skill's verification steps for affected slides, including any affected by shared styling or navigation changes.
- For a requested updated export, repeat the export and verification steps on the edited revision before presenting it.
