// Shared test helpers. The *active* template (fixtures/templates/example.xml) changes whenever a
// theme is imported through Studio, so tests must never depend on it: they seed their temporary
// workspaces from the immutable Studio default theme instead.
import { mkdir, copyFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';

export const SEED = Object.freeze([
  ['fixtures/reference/studio-regression-blog.json', 'fixtures/data/blog.json'],
  ['fixtures/reference/studio-regression-theme.xml', 'fixtures/templates/example.xml'],
  ['apps/dashboard/index.html', 'apps/dashboard/index.html']
]);

export async function seedProject(source, destination) {
  for (const [from, to] of SEED) {
    await mkdir(dirname(join(destination, to)), { recursive: true });
    await copyFile(join(source, from), join(destination, to));
  }
}
