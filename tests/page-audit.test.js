import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, mkdir, copyFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { auditPageLocal } from '../packages/dev-server/src/page-audit.js';
import { startServer } from '../packages/dev-server/src/index.js';

const tmp = () => mkdtemp(join(tmpdir(), 'bls-audit-'));

test('auditPageLocal scores clean semantic HTML high across all four categories', () => {
  const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl"><head>
  <meta charset="utf-8">
  <title>دليل تطوير قوالب بلوجر محلياً</title>
  <meta name="description" content="شرح عملي لتطوير قوالب Blogger واختبار الأداء والسيو محلياً دون الحاجة إلى الاتصال بالإنترنت.">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <link rel="canonical" href="http://127.0.0.1:4173/">
  <meta property="og:title" content="دليل تطوير قوالب بلوجر">
  <meta property="og:description" content="شرح عملي لتطوير قوالب Blogger محلياً.">
  <meta property="og:type" content="website">
  <meta property="og:image" content="https://example.com/cover.webp">
  <meta name="twitter:card" content="summary_large_image">
  <script type="application/ld+json">{"@context":"https://schema.org","@type":"WebSite","name":"Studio"}</script>
  <style>@font-face{font-family:Demo;font-display:swap}body{margin:0}</style>
</head><body>
  <header><nav><a href="/">الرئيسية</a></nav></header>
  <main>
    <h1>دليل تطوير قوالب بلوجر</h1>
    <h2>البداية</h2>
    <p>محتوى تجريبي واضح ومفيد لاختبار التحليل المحلي.</p>
    <img src="https://example.com/a.webp" alt="صورة" width="600" height="400" loading="lazy" decoding="async">
    <a href="https://example.org" target="_blank" rel="noopener noreferrer">رابط خارجي</a>
  </main>
  <footer>حقوق النشر</footer>
</body></html>`;
  const mobile = auditPageLocal(html, '<html/>', { device: 'mobile', path: '/' });
  const desktop = auditPageLocal(html, '<html/>', { device: 'desktop', path: '/' });
  assert.equal(mobile.localEstimate, true);
  assert.equal(mobile.scores.performance, 100);
  assert.equal(mobile.scores.seo, 100);
  assert.equal(mobile.scores.accessibility, 100);
  assert.equal(mobile.scores.bestPractices, 100);
  assert.equal(mobile.structuredData.jsonLdCount, 1);
  assert.deepEqual(mobile.structuredData.types, ['WebSite']);
  assert.ok(mobile.vitals.fcpMs > desktop.vitals.fcpMs);
});

test('auditPageLocal flags performance, SEO, accessibility, and best-practice issues', () => {
  const html = `<html><head>
    <meta name="robots" content="noindex">
    <style>@import url("https://cdn.example/a.css");</style>
    <script src="https://cdn.example/1.js"></script>
    <script src="https://cdn.example/2.js"></script>
    <script type="application/ld+json">{not-json</script>
  </head><body>
    <font>old</font>
    <h1>Title</h1>
    <h3>Skipped heading</h3>
    <div id="dup">1</div><div id="dup">2</div>
    <img src="http://insecure.example/x.png">
    <a href="https://ext.example" target="_blank">unsafe</a>
  </body></html>`;
  const report = auditPageLocal(html, '<html/>', { device: 'mobile', path: '/bad' });
  assert.ok(report.scores.performance < 85);
  assert.ok(report.scores.seo < 50);
  assert.ok(report.scores.accessibility < 60);
  assert.ok(report.scores.bestPractices < 50);
  assert.equal(report.seo.hasNoIndex, true);
  assert.equal(report.seo.imgsMissingAlt, 1);
  assert.equal(report.seo.imgsMissingDims, 1);
  assert.equal(report.sizes.blockingScripts, 2);
  assert.equal(report.stats.cssImportCount, 1);
  assert.equal(report.stats.duplicateIds, 1);
  assert.equal(report.stats.unsafeBlankLinks, 1);
  assert.equal(report.stats.deprecatedTags, 1);
  assert.equal(report.structuredData.jsonLdInvalid, 1);
  assert.ok(report.recommendations.some(r => r.priority === 'high'));
});

test('dev-server exposes GET /__studio/api/template/audit for mobile and desktop', async () => {
  const root = await tmp();
  const repoRoot = resolve(process.cwd());
  await mkdir(join(root, 'fixtures/defaults'), { recursive: true });
  await mkdir(join(root, 'apps/dashboard'), { recursive: true });
  await copyFile(join(repoRoot, 'fixtures/defaults/blog.json'), join(root, 'fixtures/defaults/blog.json'));
  await copyFile(join(repoRoot, 'fixtures/defaults/theme.xml'), join(root, 'fixtures/defaults/theme.xml'));
  await copyFile(join(repoRoot, 'apps/dashboard/index.html'), join(root, 'apps/dashboard/index.html'));

  const started = await startServer({ port: 0, root, offline: true, warmAssets: false });
  const port = started.server.address().port;
  try {
    const mobile = await (await fetch(`http://127.0.0.1:${port}/__studio/api/template/audit?path=/&device=mobile`)).json();
    const desktop = await (await fetch(`http://127.0.0.1:${port}/__studio/api/template/audit?path=/&device=desktop`)).json();
    assert.equal(mobile.localEstimate, true);
    assert.equal(mobile.device, 'mobile');
    assert.equal(desktop.device, 'desktop');
    for (const key of ['performance', 'seo', 'accessibility', 'bestPractices']) {
      assert.equal(typeof mobile.scores[key], 'number');
      assert.ok(mobile.scores[key] >= 0 && mobile.scores[key] <= 100);
    }
    assert.ok(mobile.vitals.lcpMs > 0);
    assert.ok(mobile.dom.nodeCount > 0);
  } finally {
    started.close();
    await rm(root, { recursive: true, force: true });
  }
});

test('dashboard mobile bottom nav and desktop tabs fit all 9 tabs cleanly with native tools styling', async () => {
  const dashboard = await readFile(new URL('../apps/dashboard/index.html', import.meta.url), 'utf8');
  const extras = await readFile(new URL('../apps/modules/studio-extras.js', import.meta.url), 'utf8');
  assert.match(dashboard, /\.tabs\.more-open\{grid-template-columns:repeat\(12,minmax\(0,1fr\)\)/);
  assert.match(dashboard, /\.tabs\.more-open>button\[data-secondary\]\{display:flex;grid-column:span 4/);
  assert.match(dashboard, /\.tabs\.more-open>button:not\(\[data-secondary\]\)\{grid-row:3;grid-column:span 3/);
  assert.match(dashboard, /grid-template-columns:repeat\(9,minmax\(0,1fr\)\)/);
  assert.match(dashboard, /<symbol id="i-tools"/);
  assert.match(dashboard, /data-secondary data-tab="tools"><svg class="ic" aria-hidden="true"><use href="#i-tools"\/>/);
  assert.match(dashboard, /\.tools-gauges\{/);
  assert.match(dashboard, /\.tools-card\{/);
  assert.ok(!/\.(innerHTML|outerHTML|insertAdjacentHTML)\s*=/.test(extras), 'studio-extras.js must stay DOM-only without HTML string injection');
});
