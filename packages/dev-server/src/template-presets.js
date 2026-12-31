import { access, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const entries = [
  { id: 'white', name: 'White', family: null },
  { id: 'contempo', name: 'Contempo', family: 'Contempo' },
  { id: 'soho', name: 'Soho', family: 'Soho' },
  { id: 'emporio', name: 'Emporio', family: 'Emporio' },
  { id: 'notable', name: 'Notable', family: 'Notable' },
  { id: 'essential', name: 'Essential', family: 'Essential' }
];
const cleaning = { id: 'cleaning', name: 'Cleaning', family: null };
const byId = new Map([...entries, cleaning].map(entry => [entry.id, entry]));
const pathFor = (root, entry) => join(root, entry.id === 'cleaning' ? 'fixtures/utilities' : 'fixtures/gallery', entry.id + '.xml');
const info = entry => ({ ...entry, provenance: 'studio-original' });

export async function listTemplatePresets(root, activeXml) {
  const results = await Promise.all(entries.map(async entry => {
    try {
      const contents = await readFile(pathFor(root, entry), 'utf8');
      return { ...info(entry), active: contents === activeXml };
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      return null;
    }
  }));
  return results.filter(Boolean);
}

export async function readTemplatePreset(root, id) {
  const entry = byId.get(id);
  if (!entry) throw Object.assign(new Error('Unknown template preset'), { status: 404 });
  const path = pathFor(root, entry);
  await access(path).catch(error => {
    if (error.code === 'ENOENT') throw Object.assign(new Error('Template preset is missing from this copy of Studio'), { status: 404 });
    throw error;
  });
  return { xml: await readFile(path, 'utf8'), preset: info(entry) };
}

// The utility is intentionally separate from the six design presets.
export async function cleaningStatus(root, activeXml) {
  try {
    const { xml } = await readTemplatePreset(root, 'cleaning');
    return { available: true, active: xml === activeXml };
  } catch (error) {
    if (error.status !== 404) throw error;
    return { available: false, active: false };
  }
}

export function parsePreviewPath(path, base) {
  if (typeof path !== 'string' || path.length > 2048 || !path.startsWith('/') || path.startsWith('//') || /[\\\x00-\x20\x7f]/.test(path)) {
    throw Object.assign(new Error('Invalid preview path'), { status: 400 });
  }
  const url = new URL(path, base);
  if (url.origin !== new URL(base).origin) throw Object.assign(new Error('Invalid preview path'), { status: 400 });
  return url;
}
