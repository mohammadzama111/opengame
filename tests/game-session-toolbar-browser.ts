// Run with node --experimental-strip-types --test tests/game-session-toolbar-browser.ts.
import assert from 'node:assert/strict';
import test from 'node:test';
import puppeteer from 'puppeteer-core';
import { browserExecutable } from '../browser.ts';

test('owned game actions leave room for the selector and wrap on small viewers', async () => {
  const browser = await puppeteer.launch({ executablePath: await browserExecutable(), headless: true });
  try {
    const page = await browser.newPage();
    // Model the occupied widths of an owned game's controls without a trial feed or account API.
    await page.setContent(`
      <style>
        * { box-sizing: border-box; --motion-space-4: 4px; --motion-space-8: 8px; --motion-space-10: 10px; }
        .om-session-actions { display: flex; gap: 6px; }
      </style>
      <div class="om-sa-viewer">
        <header class="om-sa-viewer-toolbar om-sa-game-studio-bar" data-game-studio>
          <div class="om-sa-game-studio-views" style="width:144px">Preview / Code</div>
          <div class="om-sa-game-studio-center">
            <div class="om-sa-game-browser-bar">
              <span style="flex:none;width:36px">View</span>
              <button class="om-sa-game-target-trigger">My game project</button>
            </div>
          </div>
          <div class="om-sa-game-studio-actions">
            <button class="om-sa-share-trigger om-sa-publish-trigger">Publish</button>
            <span style="width:128px">Share / Viewer</span>
            <div class="om-session-actions">
              <a data-layout="header" style="width:90px">Pricing</a>
              <button class="om-header-action om-game-mcp">MCP</button>
              <button style="width:60px">Login</button>
            </div>
          </div>
        </header>
      </div>`);
    for (const name of ['superAgent', 'gameSessionToolbar']) {
      await page.addStyleTag({ path: `studio/src/super-agent/${name}.css` });
    }
    for (const width of [320, 400, 480, 500, 540, 560, 620]) {
      const layout = await page.$eval('.om-sa-viewer', (viewer, size) => {
        (viewer as HTMLElement).style.width = size + 'px';
        const rect = (selector: string) => viewer.querySelector(selector)!.getBoundingClientRect();
        const actions = rect('.om-sa-game-studio-actions');
        const selector = rect('.om-sa-game-target-trigger');
        const bar = rect('header');
        return {
          wrapped: actions.top >= selector.bottom,
          fits: actions.left >= bar.left && actions.right <= bar.right && actions.bottom <= bar.bottom,
          titleWidth: selector.width,
        };
      }, width);
      assert.equal(layout.wrapped, width <= 540, `wrap at ${width}px`);
      assert.ok(layout.fits && layout.titleWidth >= (width <= 360 ? 24 : 40), `${width}px: ${JSON.stringify(layout)}`);
    }
  } finally {
    await browser.close();
  }
});
