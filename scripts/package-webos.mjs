import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const requiredFiles = [
  'appinfo.json', 'index.html', 'src/screens/connection.css',
  'dist/index.js', 'dist/screens/connection.js', 'dist/screens/status.js',
];
const packageIdPattern = /^[a-z0-9][a-z0-9.-]{2,127}$/;
const versionPattern = /^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$/;

export async function validateWebOsApp(appDirectory) {
  const appRoot = resolve(appDirectory);
  const info = JSON.parse(await readFile(join(appRoot, 'appinfo.json'), 'utf8'));
  if (!packageIdPattern.test(info.id) || !versionPattern.test(info.version) || info.type !== 'web' || info.main !== 'index.html') {
    throw new Error('Invalid webOS application metadata');
  }
  for (const relative of requiredFiles) await readFile(join(appRoot, relative));
  const html = await readFile(join(appRoot, 'index.html'), 'utf8');
  for (const entry of ['dist/index.js', 'src/screens/connection.css']) {
    if (!html.includes(entry)) throw new Error('WebOS launch document references are incomplete');
  }
  const entrypoint = await readFile(join(appRoot, info.main), 'utf8');
  if (!entrypoint.includes('<main id="app">')) throw new Error('WebOS launch entrypoint is invalid');
  return { appRoot, id: info.id, version: info.version };
}

function tarEntry(name, contents) {
  const header = Buffer.alloc(512);
  function field(offset, length, value) { header.write(value, offset, length, 'utf8'); }
  function octal(offset, length, value) { field(offset, length, `${Math.floor(value).toString(8).padStart(length - 1, '0')}\0`); }
  field(0, 100, name); octal(100, 8, 0o644); octal(108, 8, 0); octal(116, 8, 0); octal(124, 12, contents.length); octal(136, 12, 0);
  header.fill(0x20, 148, 156); header[156] = 0x30; field(257, 6, 'ustar\0'); field(263, 2, '00');
  let checksum = 0; for (const byte of header) checksum += byte;
  field(148, 8, `${checksum.toString(8).padStart(6, '0')}\0 `);
  const padding = Buffer.alloc((512 - (contents.length % 512)) % 512);
  return Buffer.concat([header, contents, padding]);
}
function tarArchive(files) {
  return gzipSync(Buffer.concat([...files.map(([name, data]) => tarEntry(name, data)), Buffer.alloc(1024)]), { level: 9, mtime: 0 });
}
function arArchive(members) {
  const chunks = [Buffer.from('!<arch>\n')];
  for (const [name, data] of members) {
    const header = Buffer.alloc(60, 0x20);
    header.write(`${name}/`, 0, 'ascii'); header.write('0', 16, 'ascii'); header.write('0', 28, 'ascii'); header.write('0', 34, 'ascii'); header.write('100644', 40, 'ascii'); header.write(String(data.length), 48, 'ascii'); header.write('`\n', 58, 'ascii');
    chunks.push(header, data); if (data.length % 2) chunks.push(Buffer.from('\n'));
  }
  return Buffer.concat(chunks);
}

export async function packageWebOsApp(appDirectory, outputDirectory) {
  const app = await validateWebOsApp(appDirectory);
  const output = resolve(outputDirectory);
  await mkdir(output, { recursive: true });
  await mkdir(output, { recursive: true });
  const temp = await mkdtemp(join(tmpdir(), 'vpn-webos-package-'));
  const artifact = join(output, `${app.id}_${app.version}_all.ipk`);
  try {
    const dataFiles = await Promise.all(requiredFiles.map(async (relative) => [relative, await readFile(join(app.appRoot, relative))]));
    const control = Buffer.from([
      `Package: ${app.id}`,
      `Version: ${app.version}`,
      'Architecture: all',
      'Maintainer: Personal',
      'Description: LG VPN Companion control client',
      '',
    ].join('\n'));
    const archive = arArchive([
      ['debian-binary', Buffer.from('2.0\n')],
      ['control.tar.gz', tarArchive([['control', control]])],
      ['data.tar.gz', tarArchive(dataFiles)],
    ]);
    await writeFile(artifact, archive, { mode: 0o644 });
    return artifact;
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const appDirectory = resolve('apps/webos-tv');
  const outputDirectory = resolve(process.argv[2] ?? 'build/webos');
  try {
    const artifact = await packageWebOsApp(appDirectory, outputDirectory);
    process.stdout.write(`Packaged webOS application: ${artifact}\n`);
  } catch {
    process.stderr.write('webOS application packaging failed; check the build output and required host archiving tools.\n');
    process.exitCode = 1;
  }
}
