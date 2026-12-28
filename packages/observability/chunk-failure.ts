/** Keep boot recovery, error notices and crash tags aligned without importing the SDK. */
export function chunkFailureCategory(message: unknown): 'css_load' | 'chunk_load' | undefined {
  if (typeof message !== 'string') return;
  if (/unable to preload css for |loading css chunk/i.test(message)) return 'css_load';
  if (/dynamically imported module|loading chunk|importing a module script|chunkloaderror/i.test(message)) return 'chunk_load';
}
