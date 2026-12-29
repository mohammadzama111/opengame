export function renderSocialTemplateAttachmentEntry(id: string, title: string) {
  return {
    type: 'social-template',
    templateId: id,
    title,
    category: 'social-viral',
    lookupHint: `Call opendesign_catalog(kind="templates", action="get", studio="motion", category="social-viral", id="${id}") to load the authoritative SKILL.md, recipe, and guardrails before generating.`,
  };
}

const CONTROLLED_RECIPE_PATTERN = /"(?:agentSpec|skillMarkdown)"|\bagentSpec\b|\bskillMarkdown\b/;

/**
 * Redacts private/controlled template recipes (`agentSpec`, `skillMarkdown`, `recipeAccess`)
 * before tool outputs are emitted to SSE timelines, persisted to `outputPreview`, or exported.
 */
export function sanitizeControlledToolOutput(value: unknown, depth = 0): unknown {
  if (depth > 8 || value === null || value === undefined) return value;
  if (typeof value === 'string') {
    if (!CONTROLLED_RECIPE_PATTERN.test(value)) return value;
    try {
      const parsed: unknown = JSON.parse(value);
      if (parsed && typeof parsed === 'object') {
        return JSON.stringify(sanitizeControlledToolOutput(parsed, depth + 1));
      }
    } catch {
      // fail-open: non-JSON or truncated recipe string falls through to whole-string redaction.
    }
    return '[redacted controlled template recipe]';
  }
  if (Array.isArray(value)) {
    let changed = false;
    const next = value.map(item => {
      const sanitized = sanitizeControlledToolOutput(item, depth + 1);
      if (sanitized !== item) changed = true;
      return sanitized;
    });
    return changed ? next : value;
  }
  if (typeof value === 'object') {
    const rec = value as Record<string, unknown>;
    let changed = false;
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(rec)) {
      if (key === 'agentSpec') {
        out[key] = { redacted: true };
        changed = true;
        continue;
      }
      if (key === 'skillMarkdown') {
        out[key] = '[redacted]';
        changed = true;
        continue;
      }
      if (key === 'recipeAccess') {
        changed = true;
        continue;
      }
      const sanitized = sanitizeControlledToolOutput(entry, depth + 1);
      if (sanitized !== entry) changed = true;
      out[key] = sanitized;
    }
    return changed ? out : value;
  }
  return value;
}
