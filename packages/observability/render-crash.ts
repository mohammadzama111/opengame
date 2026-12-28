import { chunkFailureCategory } from './chunk-failure.ts';

// Keep in sync with Studio's workspace URLs. Only constants from the route
// table may appear in an event, even for malformed paths and unknown slugs.
const routes = new Set([
  '404', 'account', 'agent', 'apps', 'assets', 'audio', 'brand-kit', 'cinema',
  'create', 'design', 'editor', 'explore', 'game', 'image', 'mcp-setup',
  'model-hub', 'models', 'motion', 'open', 'plugins', 'scenarios', 'settings',
  'short-drama', 'skills', 'sound', 'studios', 'templates', 'tv', 'video',
]);

function routeTemplate(): string {
  const path = globalThis.location?.pathname?.replace(/^\/studio(?=\/|$)/, '') ?? '';
  if (!path || path === '/') return '/';
  const [, root, child, detail] = path.split('/', 4);
  if (!routes.has(root)) return '/:unknown';
  if (!child) return '/' + root;
  if (root === 'design' && child === 'projects') return detail ? '/design/projects/:id' : '/design/projects';
  if (root === 'studios') return detail ? '/studios/:studio/:scene' : '/studios/:studio';
  if (root === 'settings') return '/settings/:section';
  if (root === 'create') return '/create/:scene';
  if (root === 'models' && child === 'hub') return detail ? '/models/hub/:id' : '/models/hub';
  return '/' + root + '/:id';
}

const errorNames = new Set([
  'Error', 'TypeError', 'ReferenceError', 'RangeError', 'SyntaxError', 'URIError',
  'ChunkLoadError', 'DOMException', 'AbortError', 'NetworkError', 'SecurityError',
]);

export function renderCrashTags(error: unknown) {
  let name = 'unknown';
  let category = 'render';
  try {
    if (error instanceof Error) {
      const candidate = error.name;
      name = errorNames.has(candidate) ? candidate : 'Error';
      category = chunkFailureCategory(error.message) ?? (name === 'ChunkLoadError' ? 'chunk_load' : 'render');
    }
  } catch {
    // A thrown value may expose hostile getters. Never serialize the value.
  }
  return { error_name: name, error_category: category, route_template: routeTemplate() };
}
