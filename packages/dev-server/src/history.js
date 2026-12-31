// Sequential snapshot history and compact line diff for the active template XML.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, readdir, unlink } from 'node:fs/promises';
import { join } from 'node:path';

const MAX_SNAPSHOTS = 20;
const SNAPSHOT_NAME = /^(\d{13})-([a-z]+)-([a-f0-9]{10})\.xml$/;

export async function recordSnapshot(historyDir, xml, reason = 'edit') {
  if (typeof xml !== 'string' || !xml.length) return null;
  const safeReason = /^[a-z]+$/.test(reason) ? reason : 'edit';
  const hash = createHash('sha256').update(xml).digest('hex').slice(0, 10);
  await mkdir(historyDir, { recursive: true, mode: 0o700 });
  const existing = (await readdir(historyDir).catch(() => [])).filter(name => SNAPSHOT_NAME.test(name)).sort().reverse();
  if (existing[0] && existing[0].endsWith(`-${hash}.xml`)) {
    return { id: existing[0].slice(0, -4), reason: safeReason, hash, bytes: Buffer.byteLength(xml), deduplicated: true };
  }
  const filename = `${String(Date.now()).padStart(13, '0')}-${safeReason}-${hash}.xml`;
  await writeFile(join(historyDir, filename), xml, { flag: 'wx', mode: 0o600 });
  const updated = (await readdir(historyDir)).filter(name => SNAPSHOT_NAME.test(name)).sort();
  while (updated.length > MAX_SNAPSHOTS) {
    const oldest = updated.shift();
    await unlink(join(historyDir, oldest)).catch(() => {});
  }
  return { id: filename.slice(0, -4), reason: safeReason, hash, bytes: Buffer.byteLength(xml), deduplicated: false };
}

export async function listSnapshots(historyDir) {
  const files = (await readdir(historyDir).catch(() => [])).filter(name => SNAPSHOT_NAME.test(name)).sort().reverse();
  return files.map(name => {
    const match = SNAPSHOT_NAME.exec(name);
    return { id: name.slice(0, -4), timestamp: Number(match[1]), iso: new Date(Number(match[1])).toISOString(), reason: match[2], hash: match[3] };
  });
}

export async function readSnapshot(historyDir, id) {
  if (typeof id !== 'string' || !SNAPSHOT_NAME.test(`${id}.xml`)) return null;
  try { return await readFile(join(historyDir, `${id}.xml`), 'utf8'); }
  catch { return null; }
}

// Lightweight line-oriented diff summary (no external deps, bounded output).
export function diffLines(before, after, maxChanges = 120) {
  const a = String(before ?? '').split(/\r?\n/);
  const b = String(after ?? '').split(/\r?\n/);
  let prefix = 0;
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (suffix < a.length - prefix && suffix < b.length - prefix && a[a.length - 1 - suffix] === b[b.length - 1 - suffix]) suffix++;
  const aMid = a.slice(prefix, a.length - suffix);
  const bMid = b.slice(prefix, b.length - suffix);
  const hunks = [];
  let added = 0, removed = 0;
  const maxLen = Math.max(aMid.length, bMid.length);
  for (let i = 0; i < maxLen; i++) {
    const left = i < aMid.length ? aMid[i] : undefined;
    const right = i < bMid.length ? bMid[i] : undefined;
    if (left === right) continue;
    if (left !== undefined) {
      removed++;
      if (hunks.length < maxChanges) hunks.push({ type: 'remove', line: prefix + i + 1, text: left.slice(0, 240) });
    }
    if (right !== undefined) {
      added++;
      if (hunks.length < maxChanges) hunks.push({ type: 'add', line: prefix + i + 1, text: right.slice(0, 240) });
    }
  }
  return { added, removed, identical: before === after, truncated: added + removed > maxChanges, hunks };
}
