# Export and Scoped Iteration

## Exporting deck deliverables (`.pptx`, `.pdf`, `.png`)

Generate export files only when the user explicitly asks for them. Never claim an exported file exists unless it has actually been written and verified.

- Use the active host’s supported export and delivery locations. Use `/workspace/exports/` only when the host provides it for delivery. Preserve valid Unicode titles in path-safe filenames.
- If an export format cannot be generated cleanly in the current sandbox (for example, when a required converter library is unavailable), explain the exact limitation honestly and present the verified HTML deck as partial source delivery rather than claiming the export succeeded.

| Format | Output | Notes |
| --- | --- | --- |
| `pptx` | PowerPoint file | Built at 16:9 (`1920×1080` aspect) from the deck slides with speaker notes attached |
| `pdf` | Multi-page PDF | One `1920×1080` slide per page with zero clipping |
| `png` | Slide images | Full `1920×1080` resolution |
| `html` | Standalone HTML file | Optional portable snapshot with local styles, scripts, and images inlined when requested |

## Verifying exported deliverables

Before sharing an exported file:

- **`.pptx` verification:** Confirm exact 16:9 slide dimensions, exact slide count matching the HTML deck's `.slide` elements, non-empty rendered slides without clipped or overlapping text, and speaker-notes coverage matching the deck's `#speaker-notes` JSON array or `<aside class="notes">` elements.
- **`.pdf` / `.png` verification:** Confirm expected page/image count, non-zero file size, 16:9 framing, crisp typography, and loaded imagery with no broken elements.

## In-place iteration and preview annotations

- For follow-up edits (theme swaps, slide additions or removals, copy revisions, or turn-attached preview comments), edit the existing mounted deck project (`/workspace/projects/<projectId>/`) in place — never create a duplicate project.
- Scope edits strictly to the requested or annotated slides; preserve untouched slides, shared palette/typography tokens, relative `./assets/` paths, and the `od:slide` / `od:deck-ready` deck protocol handlers.
- Verify the updated deck through the deck Skill’s host-supported checks, paying particular attention to the affected slides.
- If the user also requested an updated `.pptx`, `.pdf` or `.png`, regenerate and verify it through the supported export path before presenting the result. Report any missing export separately.
