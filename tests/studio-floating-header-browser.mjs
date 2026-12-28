// Run with node --test tests/studio-floating-header-browser.mjs after npm run build:studio.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import gameManifest from '../packages/game/open-design.json' with { type: 'json' };
import { runtimeProductTag } from '../shared/product-identity.ts';

const studio = new URL('../studio/build/', import.meta.url);
const origin = 'http://127.0.0.1:15379';

async function openStudio(t, path, guest = false) {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'en-US' });
  await page.context().addCookies([{ name: 'od_bf_yearend_modal_seen_cloud', value: '1', url: origin }]);
  const html = (await readFile(new URL('index.html', studio), 'utf8')).replace('</head>',
    runtimeProductTag(gameManifest.od.tracking.product) + `
    <meta name="openmotion-runtime" content="cloud-diskless">
    <meta name="openmotion-auth" content="${guest ? 'guest' : 'session'}" data-one-tap="0">
    <meta name="cloud-features" content="gameStudio"></head>`);
  await page.route('**/*', async route => {
    const { origin: site, pathname } = new URL(route.request().url());
    if (site !== origin) return route.abort();
    if (pathname === path) return route.fulfill({ contentType: 'text/html', body: html });
    if (pathname.startsWith('/editor-assets/') || pathname.startsWith('/design-system/')) {
      const file = pathname.startsWith('/editor-assets/') ? new URL('.' + pathname, studio)
        : new URL('../packages' + pathname, import.meta.url);
      return route.fulfill({ path: fileURLToPath(file) });
    }
    if (pathname === '/auth/session' || pathname.endsWith('/account/summary')) {
      return route.fulfill({ json: guest ? { authenticated: false }
        : { authenticated: true, user: { id: 'test' }, activeWorkspace: { id: 'workspace' } } });
    }
    return route.fulfill({ json: { items: [], games: [], counts: {}, total: 0, projects: [], sessions: [], agents: [], conversations: [], runtimes: [] } });
  });
  await page.goto(origin + path);
  return page;
}

test('Create keeps template search and categories together below the stage header', async t => {
  const page = await openStudio(t, '/agent', true);
  const input = page.locator('.om-home-template-search input');
  await input.waitFor();
  await page.locator('.om-sa-messages').evaluate(el => { el.scrollTop = el.scrollHeight; });
  await page.locator('.om-sa-dock-slot[data-position="compact"]').waitFor();
  const header = await page.locator('.om-stage-top-right-bar').boundingBox();
  for (const el of [input, page.locator('.om-home-template-tabs')]) {
    const rect = await el.boundingBox();
    assert.ok(rect.y >= header.y + header.height, 'The header must not obscure either row of gallery controls');
  }
  await input.click();
  await page.keyboard.type('game');
  assert.equal(await input.inputValue(), 'game');
});

test('Scrolling Create dismisses the model menu before the trigger reaches the header', async t => {
  const page = await openStudio(t, '/agent');
  const picker = page.locator('.om-sa-home .om-sa-model-trigger');
  const menu = page.locator('.om-sa-model-popover');
  await picker.click();
  await menu.waitFor();
  await page.locator('.om-sa-messages').evaluate(el => { el.scrollTop += 24; });
  await menu.waitFor({ state: 'hidden', timeout: 3000 });
  assert.equal(await picker.getAttribute('aria-expanded'), 'false');
  await picker.click();
  await menu.waitFor();
  await page.keyboard.press('Escape');
  await menu.waitFor({ state: 'hidden' });
});
