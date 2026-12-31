// Blogger upload-readiness validator: checks the strict structural rules Blogger enforces on XML upload.
import { parseXml } from '../../xml-parser/src/index.js';
import { scanTemplate } from './template-scan.js';

const SOFT_SIZE_BYTES = 1.5 * 1024 * 1024;
const HARD_SIZE_BYTES = 5 * 1024 * 1024;
const KNOWN_NAMESPACES = ['xmlns:b', 'xmlns:data', 'xmlns:expr'];

export function validateForBlogger(xml) {
  const errors = [];
  const warnings = [];
  const checks = [];
  const bytes = Buffer.byteLength(String(xml ?? ''), 'utf8');

  if (typeof xml !== 'string' || !xml.trim()) {
    return {
      readyForBlogger: false,
      bytes,
      errors: [{ code: 'empty', message: 'Template XML is empty.' }],
      warnings,
      checks: [{ id: 'xml-valid', ok: false, label: 'Valid XML' }]
    };
  }

  let tree;
  let scan;
  try {
    tree = parseXml(xml);
    scan = scanTemplate(xml);
    checks.push({ id: 'xml-valid', ok: true, label: 'Valid XML' });
  } catch (error) {
    errors.push({ code: 'xml-syntax', message: error.message, line: error.line, column: error.column });
    return {
      readyForBlogger: false,
      bytes,
      errors,
      warnings,
      checks: [{ id: 'xml-valid', ok: false, label: 'Valid XML' }]
    };
  }

  // 1. Single <html> root + Blogger namespaces
  const roots = tree.children.filter(node => node.type === 'element');
  const htmlRoot = roots.length === 1 && roots[0].name.toLowerCase() === 'html' ? roots[0] : null;
  checks.push({ id: 'single-html-root', ok: Boolean(htmlRoot), label: 'Single <html> root element' });
  if (!htmlRoot) errors.push({ code: 'root-element', message: 'Blogger requires a single <html> root element.' });

  const missingNs = htmlRoot ? KNOWN_NAMESPACES.filter(ns => !htmlRoot.attributes[ns]) : KNOWN_NAMESPACES;
  checks.push({ id: 'namespaces', ok: missingNs.length === 0, label: 'Blogger XML namespaces (b, data, expr)' });
  if (missingNs.length) {
    warnings.push({ code: 'missing-namespaces', message: `Missing XML namespace declarations on <html>: ${missingNs.join(', ')}` });
  }

  // 2. Mandatory <b:skin>
  let skinCount = 0;
  let headFound = false;
  let bodyFound = false;
  const sectionIds = new Set();
  const widgetIds = new Set();
  const globalIncludables = new Set();
  const duplicateSections = [];
  const duplicateWidgets = [];
  const badWidgetIds = [];
  const missingSectionIds = [];
  const missingWidgetMeta = [];
  const duplicateIncludables = [];

  (function walk(node, insideWidget = false, insideDefault = false) {
    if (node.type === 'element') {
      const name = node.name;
      if (name === 'head') headFound = true;
      if (name === 'body') bodyFound = true;
      if (name === 'b:skin') skinCount++;
      if (name === 'b:section') {
        const id = node.attributes.id || '';
        if (!id) missingSectionIds.push(node.start);
        else if (sectionIds.has(id)) duplicateSections.push(id);
        else sectionIds.add(id);
      }
      if (name === 'b:widget') {
        const id = node.attributes.id || '';
        const type = node.attributes.type || '';
        if (!id || !type) missingWidgetMeta.push(id || type || 'unnamed');
        else {
          if (widgetIds.has(id)) duplicateWidgets.push(id);
          else widgetIds.add(id);
          if (!/^[A-Za-z][A-Za-z0-9]*\d+$/.test(id)) badWidgetIds.push(id);
        }
        const localIds = new Set();
        for (const child of node.children || []) {
          if (child.type === 'element' && child.name === 'b:includable' && child.attributes.id) {
            if (localIds.has(child.attributes.id)) duplicateIncludables.push(`${id}:${child.attributes.id}`);
            localIds.add(child.attributes.id);
          }
        }
        for (const child of node.children || []) walk(child, true, insideDefault);
        return;
      }
      if (name === 'b:defaultmarkup' || name === 'b:defaultmarkups') {
        for (const child of node.children || []) walk(child, insideWidget, true);
        return;
      }
      if (name === 'b:includable' && !insideWidget && !insideDefault && node.attributes.id) {
        if (globalIncludables.has(node.attributes.id)) duplicateIncludables.push(node.attributes.id);
        globalIncludables.add(node.attributes.id);
      }
    }
    for (const child of node.children || []) walk(child, insideWidget, insideDefault);
  })(tree);

  checks.push({ id: 'has-head-body', ok: headFound && bodyFound, label: '<head> and <body> sections present' });
  if (!headFound) errors.push({ code: 'missing-head', message: 'Missing <head> element.' });
  if (!bodyFound) errors.push({ code: 'missing-body', message: 'Missing <body> element.' });

  checks.push({ id: 'has-skin', ok: skinCount > 0, label: 'At least one <b:skin> block' });
  if (!skinCount) errors.push({ code: 'missing-skin', message: 'Blogger requires at least one <b:skin> element inside <head>.' });

  checks.push({ id: 'unique-sections', ok: missingSectionIds.length === 0 && duplicateSections.length === 0, label: 'Unique b:section IDs' });
  if (missingSectionIds.length) errors.push({ code: 'section-missing-id', message: `${missingSectionIds.length} <b:section> element(s) are missing an id attribute.` });
  if (duplicateSections.length) errors.push({ code: 'duplicate-section-id', message: `Duplicate b:section IDs: ${[...new Set(duplicateSections)].join(', ')}` });

  checks.push({ id: 'unique-widgets', ok: missingWidgetMeta.length === 0 && duplicateWidgets.length === 0, label: 'Unique b:widget IDs and types' });
  if (missingWidgetMeta.length) errors.push({ code: 'widget-missing-meta', message: `Widget(s) missing id or type: ${missingWidgetMeta.slice(0, 5).join(', ')}` });
  if (duplicateWidgets.length) errors.push({ code: 'duplicate-widget-id', message: `Duplicate b:widget IDs: ${[...new Set(duplicateWidgets)].join(', ')}` });
  if (badWidgetIds.length) warnings.push({ code: 'widget-id-format', message: `Blogger prefers TypeN widget IDs (e.g. HTML1, Blog1): ${badWidgetIds.slice(0, 5).join(', ')}` });

  checks.push({ id: 'unique-includables', ok: duplicateIncludables.length === 0, label: 'No duplicate b:includable IDs' });
  if (duplicateIncludables.length) errors.push({ code: 'duplicate-includable', message: `Duplicate b:includable IDs: ${[...new Set(duplicateIncludables)].slice(0, 8).join(', ')}` });

  checks.push({ id: 'known-blogger-tags', ok: scan.unsupported.length === 0, label: 'No unsupported b:/macro: tags' });
  if (scan.unsupported.length) {
    warnings.push({ code: 'unsupported-tags', message: `Unsupported tags detected locally: ${scan.unsupported.map(t => t.name).join(', ')}` });
  }

  checks.push({ id: 'file-size', ok: bytes <= HARD_SIZE_BYTES, label: `File size within limit (${(bytes / 1024).toFixed(1)} KB)` });
  if (bytes > HARD_SIZE_BYTES) errors.push({ code: 'size-limit', message: `Template exceeds 5 MB limit (${(bytes / (1024 * 1024)).toFixed(2)} MB).` });
  else if (bytes > SOFT_SIZE_BYTES) warnings.push({ code: 'size-warning', message: `Template is larger than 1.5 MB (${(bytes / (1024 * 1024)).toFixed(2)} MB); Blogger may reject very large themes.` });

  return {
    readyForBlogger: errors.length === 0,
    bytes,
    summary: { sections: sectionIds.size, widgets: widgetIds.size, skins: skinCount, hostedTags: scan.hosted.map(t => t.name) },
    errors,
    warnings,
    checks
  };
}

export function auditTemplateQuality(html = '', xml = '') {
  const doc = String(html || '');
  const xmlBytes = Buffer.byteLength(String(xml || ''), 'utf8');
  const htmlBytes = Buffer.byteLength(doc, 'utf8');

  const metaContent = (attr, key) => {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re1 = new RegExp(`<meta\\b[^>]*\\b${attr}\\s*=\\s*["']${escaped}["'][^>]*\\bcontent\\s*=\\s*["']([^"']*)["'][^>]*>`, 'i');
    const re2 = new RegExp(`<meta\\b[^>]*\\bcontent\\s*=\\s*["']([^"']*)["'][^>]*\\b${attr}\\s*=\\s*["']${escaped}["'][^>]*>`, 'i');
    const m = re1.exec(doc) || re2.exec(doc);
    return m ? m[1].trim() : '';
  };

  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(doc);
  const title = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : '';
  const description = metaContent('name', 'description');
  const canonicalMatch = /<link\b[^>]*\brel\s*=\s*["']canonical["'][^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>/i.exec(doc)
    || /<link\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*\brel\s*=\s*["']canonical["'][^>]*>/i.exec(doc);
  const canonical = canonicalMatch ? canonicalMatch[1].trim() : '';
  const htmlTag = /<html\b([^>]*)>/i.exec(doc)?.[1] || '';
  const hasLang = /\blang\s*=\s*["'][^"']+["']/i.test(htmlTag);
  const hasDir = /\bdir\s*=\s*["'](?:ltr|rtl|auto)["']/i.test(htmlTag);
  const hasViewport = Boolean(metaContent('name', 'viewport'));

  const h1Count = (doc.match(/<h1\b/gi) || []).length;
  const imgTags = doc.match(/<img\b[^>]*>/gi) || [];
  const imgsMissingAlt = imgTags.filter(tag => !/\balt\s*=\s*["'][^"']*["']/i.test(tag)).length;

  const og = {
    title: metaContent('property', 'og:title'),
    description: metaContent('property', 'og:description'),
    image: metaContent('property', 'og:image'),
    type: metaContent('property', 'og:type'),
    url: metaContent('property', 'og:url'),
    twitterCard: metaContent('name', 'twitter:card')
  };

  let jsonLdCount = 0;
  let jsonLdInvalid = 0;
  const ldRe = /<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let ldMatch;
  while ((ldMatch = ldRe.exec(doc))) {
    jsonLdCount++;
    try { JSON.parse(ldMatch[1].trim()); } catch { jsonLdInvalid++; }
  }

  let inlineStyleBytes = 0;
  const styleRe = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
  let stMatch;
  while ((stMatch = styleRe.exec(doc))) inlineStyleBytes += Buffer.byteLength(stMatch[1], 'utf8');

  let inlineScriptBytes = 0;
  let externalScripts = 0;
  const scriptRe = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let scMatch;
  while ((scMatch = scriptRe.exec(doc))) {
    if (/\bsrc\s*=/i.test(scMatch[1])) externalScripts++;
    else if (!/application\/ld\+json/i.test(scMatch[1])) inlineScriptBytes += Buffer.byteLength(scMatch[2], 'utf8');
  }
  const externalStylesheets = (doc.match(/<link\b[^>]*rel\s*=\s*["']stylesheet["'][^>]*>/gi) || []).length;

  const checks = [
    { id: 'seo-title', ok: Boolean(title), label: 'HTML <title>', value: title ? `${title.length} chars` : 'missing', weight: 15 },
    { id: 'seo-description', ok: Boolean(description), label: 'Meta description', value: description ? `${description.length} chars` : 'missing', weight: 10 },
    { id: 'seo-canonical', ok: Boolean(canonical), label: 'Canonical link', value: canonical || 'missing', weight: 10 },
    { id: 'seo-viewport', ok: hasViewport, label: 'Mobile viewport meta', value: hasViewport ? 'present' : 'missing', weight: 10 },
    { id: 'seo-lang', ok: hasLang && hasDir, label: 'HTML lang & dir attributes', value: `lang=${hasLang}, dir=${hasDir}`, weight: 10 },
    { id: 'seo-h1', ok: h1Count >= 1 && h1Count <= 2, label: 'Heading <h1> count (1-2)', value: String(h1Count), weight: 10 },
    { id: 'seo-img-alt', ok: imgsMissingAlt === 0, label: 'Images have alt attributes', value: `${imgTags.length - imgsMissingAlt}/${imgTags.length}`, weight: 5 },
    { id: 'og-core', ok: Boolean(og.title && og.description && og.type), label: 'OpenGraph core (title, description, type)', value: `${[og.title, og.description, og.type].filter(Boolean).length}/3`, weight: 10 },
    { id: 'og-image-card', ok: Boolean(og.image || og.twitterCard), label: 'Social image / Twitter card', value: og.twitterCard || (og.image ? 'og:image' : 'missing'), weight: 5 },
    { id: 'json-ld', ok: jsonLdCount > 0 && jsonLdInvalid === 0, label: 'Valid JSON-LD structured data', value: jsonLdCount ? `${jsonLdCount} block(s), ${jsonLdInvalid} invalid` : 'none', weight: 5 },
    { id: 'size-html', ok: htmlBytes <= 250 * 1024, label: 'Rendered HTML size <= 250 KB', value: `${(htmlBytes / 1024).toFixed(1)} KB`, weight: 5 },
    { id: 'size-inline-assets', ok: inlineStyleBytes + inlineScriptBytes <= 200 * 1024, label: 'Inline CSS+JS <= 200 KB', value: `${((inlineStyleBytes + inlineScriptBytes) / 1024).toFixed(1)} KB`, weight: 5 }
  ];

  const score = checks.reduce((sum, c) => sum + (c.ok ? c.weight : 0), 0);
  const recommendations = [];
  if (!title) recommendations.push('Add a non-empty <title> element.');
  if (!description) recommendations.push('Add <meta name="description"> for better search snippets.');
  if (!canonical) recommendations.push('Include <b:include data="blog" name="all-head-content"/> to emit a canonical link.');
  if (!hasViewport) recommendations.push('Add <meta name="viewport" content="width=device-width, initial-scale=1"/>.');
  if (h1Count === 0) recommendations.push('Add one semantic <h1> heading for the main page title.');
  if (imgsMissingAlt > 0) recommendations.push(`Add alt attributes to ${imgsMissingAlt} image(s).`);
  if (!og.title || !og.description) recommendations.push('Include openGraphMetaData or og:title/og:description meta tags.');
  if (jsonLdInvalid > 0) recommendations.push(`Fix ${jsonLdInvalid} invalid JSON-LD block(s).`);
  if (inlineStyleBytes > 120 * 1024) recommendations.push('Inline <style> exceeds 120 KB; consider trimming unused CSS.');
  if (inlineScriptBytes > 100 * 1024) recommendations.push('Inline <script> exceeds 100 KB; consider deferring or simplifying scripts.');

  return {
    score,
    seo: { title, titleLength: title.length, description, descriptionLength: description.length, canonical, hasLang, hasDir, hasViewport, h1Count, images: imgTags.length, imgsMissingAlt },
    openGraph: og,
    structuredData: { jsonLdCount, jsonLdInvalid },
    sizes: { xmlBytes, htmlBytes, inlineStyleBytes, inlineScriptBytes, externalScripts, externalStylesheets },
    checks,
    recommendations
  };
}
