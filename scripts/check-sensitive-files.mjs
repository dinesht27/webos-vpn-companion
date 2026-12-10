import { execFileSync } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export function isSensitiveTrackedFile(file) {
  const normalized = file.replaceAll('\\', '/');
  if (/(^|\/)\.env\.example$/i.test(normalized) || /\.tfvars\.example$/i.test(normalized)) return false;
  return /(^|\/)(?:secrets|credentials)\//i.test(normalized) ||
    /(^|\/)(?:\.env(?:\..*)?|[^/]+\.(?:pem|key|crt|p12|pfx)|[^/]+\.tfstate(?:\..*)?|[^/]+\.tfvars(?:\.json)?)$/i.test(normalized);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let files;
  try { files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\0').filter(Boolean); }
  catch {
    console.warn('Git metadata unavailable; scanning workspace files as a fallback.');
    files = [];
    const visit = async (directory, prefix = '') => {
      for (const entry of await readdir(directory, { withFileTypes: true })) {
        if (entry.isDirectory() && ['.git', '.venv', 'node_modules', 'dist', 'build', 'coverage', '.terraform'].includes(entry.name)) continue;
        const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
        if (entry.isDirectory()) await visit(join(directory, entry.name), relative);
        else files.push(relative);
      }
    };
    await visit(process.cwd());
  }
  if (files.some(isSensitiveTrackedFile)) {
    console.error('Tracked sensitive-file patterns detected.');
    process.exitCode = 1;
  }
}
