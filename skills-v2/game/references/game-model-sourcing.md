# 2D & 3D Game Asset & Model Sourcing

Apply this guide when searching free asset libraries, importing reusable 2D sprite packs, audio clips, or 3D GLB props/characters into a game project.

## 1. Sourcing priority & licensing discipline

1. **Free reusable libraries first:** Always search built-in parametric prop kits, workspace asset library, and free open-licensed 2D/3D catalogs (CC0, CC-BY, MIT) before proposing paid multimodal generation.
2. **Never fabricate asset URLs or invent missing catalog hits:** Report only genuinely retrieved candidates with their real source title, format (`.glb`, `.png`, `.wav`/`.mp3`), and license/attribution requirement.
3. **Report gaps honestly without unsolicited spend:** If a specialized hero character or unique boss model is not available in free catalogs, clearly list the matched free items and explicitly flag the gap—never trigger paid 3D/image generation unless the user approves spend or authorized generation is enabled.
4. **File delivery:** When asked to fetch files, verify each saved asset opens in the requested format. Count distinct usable files per requested category, excluding previews, license notices and inventories. Confirm delivery of the assets themselves and report any shortfall. Enter the project import workflow below only for an authorized game edit or build.

## 2. Importing & verifying 3D models (`.glb`)

Before wiring an imported or generated `.glb` model into a Three.js / WebGL game:
For built-in 3D props, search the library and install the selected prop into the writable target game with an optional palette. Register existing mounted game assets using their project-relative paths.

1. **Place inside `assets/` and load via relative path:** Save verified assets under the game's `assets/` directory (e.g., `assets/models/knight.glb`) and never depend on external unverified CDN URLs.
2. **Inspect geometry, scale & pivot:** Verify bounding box proportions, upright Y-up orientation, grounded pivot (feet/base at `y = 0`), embedded textures, and animation clip names if rigged.
3. **Keep bundle footprint lean:** Prefer clean low-poly/stylized GLB props and compressed textures so total project size stays well inside web-game loading and snapshot budgets (especially for offline minigame channels).
4. **Preserve provenance & license notices:** Record license attribution when importing CC-BY or third-party catalog assets so commercial release checks remain accurate.
