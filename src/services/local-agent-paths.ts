import { projectMountPath } from '../../shared/agent-projects.ts';
import type { ChatProjectRecord } from '../contracts/agent-chat-projects.ts';
import { CloudError } from '../contracts/errors.ts';

const invalid = (device = false): never => {
  throw new CloudError('INVALID_PATH', device
    ? 'This path is on the user’s computer and cannot be seen by the cloud sandbox. Upload the file or use a mounted Studio project.'
    : 'Use a path inside a writable project mounted in this conversation at /workspace/projects/<projectId>/.', { status: 400 });
};

/** Validate typed path arguments before admission. Pilot owns the isolated shell and filesystem boundary. */
export function scopedSandboxArgs(name: string, args: Record<string, unknown>, projects: ChatProjectRecord[]) {
  const mounts = projects.filter(p => p.access === 'rw' && p.shelfProjectId)
    .map(p => ({ ...p, root: projectMountPath(p.projectId, 'rw').slice(0, -1) }));
  const input = { ...args };
  const targets = new Set<string>();
  for (const field of ['path', 'file_path', 'cwd', 'root']) {
    const value = input[field];
    if (value === undefined) continue;
    if (typeof value !== 'string' || !value || value.includes('\0')) return invalid();
    if (/^(?:~|[a-z]:|file:|\\\\|\/(?!workspace\/))/i.test(value)) return invalid(true);
    if (value.includes('\\') || value.split('/').includes('..')) return invalid();
    const full = value.startsWith('/') ? value : value.startsWith('projects/') ? '/workspace/' + value
      : mounts.length === 1 ? mounts[0].root + '/' + value : invalid();
    const target = mounts.find(m => full === m.root || full.startsWith(m.root + '/'));
    if (!target || name === 'prototype_verify' && (target.studio !== 'design' || full.replace(/\/+$/, '') !== target.root)) return invalid();
    targets.add(target.projectId);
    input[field] = full;
  }
  if (name === 'bash') {
    if (!mounts.length) return invalid();
    const command = typeof args.command === 'string' ? args.command : '';
    // Give an actionable error when the CLI pasted an absolute host path into a command.
    if (/(?:^|[\s"'=])(?:\/(?:Users|home|Volumes)\/|~\/|[a-z]:[\\/]|file:\/\/)/i.test(command)) return invalid(true);
    for (const [, id] of command.matchAll(/\/workspace\/projects\/([A-Za-z0-9_-]+)/g)) {
      if (!mounts.some(m => m.projectId === id)) return invalid();
      targets.add(id);
    }
    if (!targets.size) for (const m of mounts) targets.add(m.projectId);
  }
  return { input, projectIds: [...targets] };
}
