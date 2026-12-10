import { constants } from 'node:fs';
import { open } from 'node:fs/promises';

/** Read only a regular, root- or service-owned file with 0600 or 0400 permissions. */
export async function readSecretFile(path: string, serviceUid = process.getuid?.()): Promise<string> {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = await file.stat();
    const mode = stat.mode & 0o7777;
    if (!stat.isFile() || (mode !== 0o600 && mode !== 0o400) || (stat.uid !== 0 && stat.uid !== serviceUid)) throw new Error('Secret file permissions invalid');
    const secret = (await file.readFile({ encoding: 'utf8' })).trim();
    if (!secret) throw new Error('Secret file is empty');
    return secret;
  } finally { await file.close(); }
}
/** Read on every request so atomically replaced secrets take effect without restarting. */
export function fileCredentialProvider(path: string): () => Promise<string> {
  return () => readSecretFile(path);
}
export function bearerHeader(token: string): string {
  if (!token || /[\r\n]/.test(token)) throw new Error('Invalid credential');
  return `Bearer ${token}`;
}

/** Atomically provision or rotate a secret in a private, already-managed directory. */
export async function provisionSecretFile(path: string, value: string, serviceUid = process.getuid?.()): Promise<void> {
  const { lstat, open: openFile, rename, unlink } = await import('node:fs/promises');
  const { dirname, basename, join } = await import('node:path');
  const { randomUUID } = await import('node:crypto');
  if (!value || /[\r\n]/.test(value)) throw new Error('Invalid credential');
  const directory = dirname(path);
  const info = await lstat(directory);
  if (!info.isDirectory() || (info.mode & 0o077) !== 0 || (info.uid !== 0 && info.uid !== serviceUid)) throw new Error('Secret directory permissions invalid');
  const temporary = join(directory, `.${basename(path)}.${randomUUID()}.tmp`);
  let created = false;
  try {
    const file = await openFile(temporary, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
    created = true;
    try { await file.writeFile(value, 'utf8'); await file.sync(); } finally { await file.close(); }
    await rename(temporary, path);
    created = false;
  } finally { if (created) await unlink(temporary); }
}
