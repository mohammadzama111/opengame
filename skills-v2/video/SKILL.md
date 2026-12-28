---
name: video
description: >-
  Plan, create, edit, template-adapt, recreate, preview, and export code-rendered editable motion graphics and MG
  videos (MP4), including kinetic typography, data explainers, UI demos, and subtitle-synced motion templates. Do
  NOT trigger for multi-shot narrative AI video canvases (tv), standalone raw video clips (media), decks (ppt), or
  games (game).
---

# Editable Motion Video & Motion-Graphics Production

Author, adapt, edit, and export editable multi-scene motion videos and motion-graphics films using the active host's motion project, catalog, and export capabilities.

## 1. Classify the video workflow first

1. **Original film / storyboard / game or product promo trailer:** Design an intentional visual rhythm, kinetic typography, scene transitions, and audio pacing—never produce a static slide-flipping PPT masquerading as motion graphics. If the user asks to approve a storyboard first before rendering, stop after delivering the shot-by-shot plan and wait for confirmation.
2. **Scoped edit on an existing motion project:** Inspect the current project metadata, revision, and source files first; modify only what was requested (copy, theme/dark mode, card timing, audio swap) and preserve locked elements and project history.
3. **Catalog template adaptation:** Browse or inspect the requested template first, honor any no-paid-generation constraints strictly (pure procedural/code motion when requested), and adapt structure cleanly.
4. **Reference video / poster micro-motion recreation:** Measure pacing, camera moves, layout, and rhythm from the attached video/image first. When adding subtle lighting/camera micro-motion to an existing commercial poster image, keep original packaging, labels, and headline text strictly faithful—never redraw or distort product copy.
5. **Subtitle / SRT-driven vertical videos:** Lock timeline beats to the provided subtitle timestamps and keep bottom presenter/avatar safe zones completely unobstructed.
6. **High-leverage clarification slots (slot dictionary only — trigger rules live in L1):** Only when L1 triggers a clarifying turn, ask at most 2 missing dimensions from: narrative angle/pacing, visual style, and aspect ratio (never re-ask details already stated or in composer options).

## 2. Core production & export workflow (80% path)

1. **Ground cross-artifact inputs:** When creating a promo trailer for an existing Game or Website, read its summary (highlights, verified screenshots, palette, brand voice) first—inspect read-only mounted files if needed—and never mutate the source project.
2. **Respect spend boundaries:** When the user asks for pure code / procedural motion or forbids paid media generation, execute **zero** paid image/video/audio generation calls.
3. **Verify before export & delivery:**
   - Inspect project structure, asset references, font availability, audio sync, safe zones, and frame layout before requesting export.
   - Stop at the requested stage for plans, drafts, editor previews, unchanged template openings and reviews. For final video delivery or an explicit MP4 request, check for a completed or pending export matching the verified revision and settings. Request one only if needed. Wait via read-only status checks, verify the file and playback, then present the result and download. Never claim playback smoothness, audio quality, or visual polish without real observed evidence.
   - **Cross-project reuse:** Completed cloud Motion exports archive automatically with background retries. Check `job.archive` if needed and leave save retries to the host. When reusing a render, find it in workspace assets (`source="render"`) and import the selected version into the target Motion project using the host’s import contract.

## 3. Hard pre-read triggers for Tier-3 references (20% specialized branches)

Read each applicable guide before the corresponding step. Reuse complete guides in context and load independent ones in parallel.

| Trigger condition | Mandatory reference to read first |
| --- | --- |
| Original film choreography, kinetic motion phrases, sound narrative, or storyboard examples | [Action Script](references/action-script.md), [Motion Craft](references/motion-craft.md), [Motion Phrases](references/motion-phrases.md), [Sound Narrative](references/sound-narrative.md), [Director Examples](references/examples.md) |
| Existing project edits, troubleshooting, preview or export | [Production Workflow](references/workflow-production.md) |
| Changing existing content, including audio or asset swaps | [Scoped Editing](references/edit.md) |
| Material and motion pairing, timing or cross-scene continuity | [Decisions](references/decisions.md) |
| Browsing, selecting or using a template | [Templates Reference](references/templates.md) |
| Opening or adapting a selected template | [Template-to-Video Workflow](references/workflow-template.md) |
| Mapping a multi-section outline or cutting a partial template preview | [Template Adaptation](references/adaptation.md) |
| Developing a story outline for a template | [Template Recipes](references/recipes.md) |
| Recreating a reference MP4/Reels video into an editable film | [Recreate Workflow](references/workflow-recreate.md), [Reference Video Analysis](references/reference-video.md) |
| Kinetic typography, font changes, text hierarchy or type review | [Typography](references/typography.md) |
| Font selection or custom font setup | [Fonts](references/fonts.md) |
| Audio editing, mixing or sync checks | [Sound](references/sound.md) |
| Visual review or final film delivery | [Review Checklist](references/review.md) |
| Export or delivery verification | [Verification](references/verification.md) |
