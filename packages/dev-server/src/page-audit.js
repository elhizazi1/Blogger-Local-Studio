// Zero-dependency local PageSpeed & SEO heuristic audit for Blogger Local Studio.
// Runs 100% locally on rendered HTML and raw XML (no network calls, no external Lighthouse binary).
// Scores are local estimates designed to catch real template regressions early.

function stripNonVisible(html) {
  return String(html || '')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ');
}

function getAttr(tag, name) {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>` + '`]+))', 'i');
  const m = re.exec(tag);
  return m ? (m[1] ?? m[2] ?? m[3] ?? '').trim() : null;
}

function getMetaContent(doc, attr, key) {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const tags = doc.match(/<meta\b[^>]*>/gi) || [];
  for (const tag of tags) {
    const val = getAttr(tag, attr);
    if (val && val.toLowerCase() === key.toLowerCase()) {
      const content = getAttr(tag, 'content');
      if (content !== null) return content;
    }
  }
  return '';
}

function estimateDomStats(doc) {
  const cleaned = doc.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '');
  const voidTags = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
  let count = 0;
  let depth = 0;
  let maxDepth = 0;
  const tagRe = /<(\/)?([a-zA-Z][a-zA-Z0-9:-]*)\b([^>]*)>/g;
  let m;
  while ((m = tagRe.exec(cleaned))) {
    const closing = Boolean(m[1]);
    const name = m[2].toLowerCase();
    const selfClose = /\/\s*$/.test(m[3]) || voidTags.has(name);
    if (closing) {
      depth = Math.max(0, depth - 1);
    } else {
      count++;
      if (!selfClose) {
        depth++;
        if (depth > maxDepth) maxDepth = depth;
      }
    }
  }
  return { nodeCount: count, maxDepth };
}

function clampScore(value) {
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function auditPageLocal(html = '', xml = '', { device = 'mobile', path = '/' } = {}) {
  const doc = String(html || '');
  const rawXml = String(xml || '');
  const isMobile = device !== 'desktop';

  const xmlBytes = Buffer.byteLength(rawXml, 'utf8');
  const htmlBytes = Buffer.byteLength(doc, 'utf8');
  const dom = estimateDomStats(doc);

  // Scripts & styles
  let inlineStyleBytes = 0;
  let cssImportantCount = 0;
  let cssImportCount = 0;
  let hasFontDisplaySwap = false;
  const styleRe = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
  let sm;
  while ((sm = styleRe.exec(doc))) {
    const css = sm[1];
    inlineStyleBytes += Buffer.byteLength(css, 'utf8');
    cssImportantCount += (css.match(/!important\b/gi) || []).length;
    cssImportCount += (css.match(/@import\b/gi) || []).length;
    if (/font-display\s*:\s*(?:swap|optional|fallback)/i.test(css)) hasFontDisplaySwap = true;
  }

  let inlineScriptBytes = 0;
  let blockingScripts = 0;
  let asyncOrDeferScripts = 0;
  let externalScripts = 0;
  let jsonLdCount = 0;
  let jsonLdInvalid = 0;
  const jsonLdTypes = [];

  const scriptRe = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let sc;
  while ((sc = scriptRe.exec(doc))) {
    const attrs = sc[1];
    const body = sc[2];
    const type = (getAttr(attrs, 'type') || '').toLowerCase();
    const src = getAttr(attrs, 'src');
    if (type === 'application/ld+json') {
      jsonLdCount++;
      try {
        const parsed = JSON.parse(body.trim());
        const t = Array.isArray(parsed) ? parsed.map(x => x?.['@type']).filter(Boolean) : [parsed?.['@type']].filter(Boolean);
        jsonLdTypes.push(...t);
      } catch {
        jsonLdInvalid++;
      }
      continue;
    }
    if (type === 'application/json' || type === 'text/template') continue;
    if (src) {
      externalScripts++;
      if (/\b(?:async|defer)\b/i.test(attrs) || type === 'module') asyncOrDeferScripts++;
      else blockingScripts++;
    } else {
      inlineScriptBytes += Buffer.byteLength(body, 'utf8');
    }
  }

  const linkTags = doc.match(/<link\b[^>]*>/gi) || [];
  let externalStylesheets = 0;
  let preconnectCount = 0;
  let preloadCount = 0;
  let canonical = '';
  for (const tag of linkTags) {
    const rel = (getAttr(tag, 'rel') || '').toLowerCase();
    const href = getAttr(tag, 'href') || '';
    if (/\bstylesheet\b/.test(rel)) externalStylesheets++;
    if (/\bpreconnect\b/.test(rel)) preconnectCount++;
    if (/\bpreload\b/.test(rel)) preloadCount++;
    if (/\bcanonical\b/.test(rel) && href && !canonical) canonical = href;
  }

  // Images
  const imgTags = doc.match(/<img\b[^>]*>/gi) || [];
  let imgsMissingAlt = 0;
  let imgsMissingDims = 0;
  let imgsLazy = 0;
  let imgsAsyncDecode = 0;
  let largeDataImgs = 0;
  let mixedContentUrls = 0;

  for (const tag of imgTags) {
    if (getAttr(tag, 'alt') === null) imgsMissingAlt++;
    if (getAttr(tag, 'width') === null || getAttr(tag, 'height') === null) imgsMissingDims++;
    if ((getAttr(tag, 'loading') || '').toLowerCase() === 'lazy') imgsLazy++;
    if ((getAttr(tag, 'decoding') || '').toLowerCase() === 'async') imgsAsyncDecode++;
    const src = getAttr(tag, 'src') || '';
    if (/^data:image\//i.test(src) && src.length > 20000) largeDataImgs++;
    if (/^http:\/\/(?!127\.0\.0\.1|localhost|\[::1\])/i.test(src)) mixedContentUrls++;
  }

  // Check mixed content in stylesheet/script href/src
  for (const tag of linkTags) {
    const href = getAttr(tag, 'href') || '';
    if (/^http:\/\/(?!127\.0\.0\.1|localhost|\[::1\])/i.test(href)) mixedContentUrls++;
  }

  // SEO metadata & headings
  const htmlTag = /<html\b([^>]*)>/i.exec(doc)?.[1] || '';
  const lang = getAttr(htmlTag, 'lang') || '';
  const dir = getAttr(htmlTag, 'dir') || '';
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(doc);
  const title = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : '';
  const description = getMetaContent(doc, 'name', 'description');
  const robots = getMetaContent(doc, 'name', 'robots');
  const hasNoIndex = /\bnoindex\b/i.test(robots);
  const viewport = getMetaContent(doc, 'name', 'viewport');
  const hasViewport = /width\s*=\s*device-width/i.test(viewport);

  const og = {
    title: getMetaContent(doc, 'property', 'og:title'),
    description: getMetaContent(doc, 'property', 'og:description'),
    image: getMetaContent(doc, 'property', 'og:image'),
    type: getMetaContent(doc, 'property', 'og:type'),
    url: getMetaContent(doc, 'property', 'og:url'),
    twitterCard: getMetaContent(doc, 'name', 'twitter:card')
  };

  const visibleText = stripNonVisible(doc).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const wordCount = visibleText ? visibleText.split(/\s+/).length : 0;

  // Heading hierarchy
  const headingMatches = [...stripNonVisible(doc).matchAll(/<(h[1-6])\b[^>]*>/gi)].map(m => Number(m[1][1]));
  const h1Count = headingMatches.filter(n => n === 1).length;
  let skippedHeadings = 0;
  for (let i = 1; i < headingMatches.length; i++) {
    if (headingMatches[i] > headingMatches[i - 1] + 1) skippedHeadings++;
  }

  // Links & best practices
  const aTags = doc.match(/<a\b[^>]*>/gi) || [];
  let unsafeBlankLinks = 0;
  let emptyHrefLinks = 0;
  let internalLinks = 0;
  let externalLinks = 0;
  for (const tag of aTags) {
    const href = (getAttr(tag, 'href') || '').trim();
    const target = (getAttr(tag, 'target') || '').toLowerCase();
    const rel = (getAttr(tag, 'rel') || '').toLowerCase();
    if (!href || href === '#' || /^javascript:/i.test(href)) emptyHrefLinks++;
    else if (/^https?:\/\//i.test(href) && !/^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::|\/|$)/i.test(href)) externalLinks++;
    else internalLinks++;
    if (target === '_blank' && !/\b(?:noopener|noreferrer)\b/.test(rel)) unsafeBlankLinks++;
  }

  const deprecatedTags = (doc.match(/<(?:font|center|marquee|blink|big|strike)\b/gi) || []).length;
  const hasDoctype = /^\s*<!doctype\s+html>/i.test(doc);
  const hasCharset = /<meta\b[^>]*charset\s*=/i.test(doc);
  const hasMain = /<main\b/i.test(doc);
  const hasNav = /<nav\b/i.test(doc);
  const hasHeader = /<header\b/i.test(doc);
  const hasFooter = /<footer\b/i.test(doc);

  // Duplicate IDs check
  const idSeen = new Map();
  for (const m of doc.matchAll(/\bid\s*=\s*(?:"([^"]+)"|'([^']+)')/gi)) {
    const id = (m[1] ?? m[2] ?? '').trim();
    if (!id) continue;
    idSeen.set(id, (idSeen.get(id) || 0) + 1);
  }
  const duplicateIds = [...idSeen.values()].filter(v => v > 1).length;

  // ── 1. Local Performance (PageSpeed-style heuristic score) ──
  let perfScore = 100;
  const budgetHtml = isMobile ? 120 * 1024 : 200 * 1024;
  const budgetInlineCss = isMobile ? 75 * 1024 : 120 * 1024;
  const budgetInlineJs = isMobile ? 60 * 1024 : 100 * 1024;
  const budgetNodes = isMobile ? 800 : 1400;

  if (blockingScripts > 0) perfScore -= Math.min(25, blockingScripts * (isMobile ? 7 : 4));
  if (externalStylesheets > 2) perfScore -= Math.min(12, (externalStylesheets - 2) * 3);
  if (cssImportCount > 0) perfScore -= Math.min(12, cssImportCount * 6);
  if (htmlBytes > budgetHtml) perfScore -= Math.min(18, Math.ceil((htmlBytes - budgetHtml) / (40 * 1024)) * 4);
  if (inlineStyleBytes > budgetInlineCss) perfScore -= Math.min(12, Math.ceil((inlineStyleBytes - budgetInlineCss) / (30 * 1024)) * 3);
  if (inlineScriptBytes > budgetInlineJs) perfScore -= Math.min(15, Math.ceil((inlineScriptBytes - budgetInlineJs) / (30 * 1024)) * 4);
  if (dom.nodeCount > budgetNodes) perfScore -= Math.min(15, Math.ceil((dom.nodeCount - budgetNodes) / 300) * 4);
  if (dom.maxDepth > 24) perfScore -= Math.min(8, Math.ceil((dom.maxDepth - 24) / 4) * 2);
  if (imgsMissingDims > 0) perfScore -= Math.min(10, imgsMissingDims * 2);
  if (imgTags.length > 3 && imgsLazy === 0) perfScore -= 6;
  if (largeDataImgs > 0) perfScore -= Math.min(10, largeDataImgs * 5);
  perfScore = clampScore(perfScore);

  // Simulated Core Web Vitals estimate (clearly marked as local heuristic)
  const estFcpMs = Math.round(
    (isMobile ? 650 : 320) +
    blockingScripts * (isMobile ? 220 : 110) +
    externalStylesheets * (isMobile ? 140 : 70) +
    cssImportCount * 240 +
    (inlineStyleBytes / 1024) * (isMobile ? 4.2 : 1.8) +
    (htmlBytes / 1024) * (isMobile ? 2.5 : 1.1)
  );
  const estLcpMs = Math.round(
    estFcpMs +
    (isMobile ? 450 : 220) +
    (inlineScriptBytes / 1024) * (isMobile ? 4.5 : 2) +
    (imgTags.length > 0 && !imgTags[0].includes('fetchpriority') ? (isMobile ? 180 : 80) : 0)
  );
  const estCls = Number(Math.min(0.45, imgsMissingDims * 0.035 + (hasFontDisplaySwap ? 0.01 : 0.02)).toFixed(3));
  const estTbtMs = Math.round(
    blockingScripts * (isMobile ? 95 : 35) +
    (inlineScriptBytes / 1024) * (isMobile ? 2.6 : 1.0) +
    Math.max(0, dom.nodeCount - 600) * (isMobile ? 0.14 : 0.05)
  );

  // ── 2. Local SEO Score ──
  const seoChecks = [
    { id: 'seo-title', ok: Boolean(title), label: 'HTML <title>', value: title ? `${title.length} chars` : 'missing', weight: 15 },
    { id: 'seo-title-len', ok: title.length >= 15 && title.length <= 70, label: 'Title length (15-70)', value: `${title.length} chars`, weight: 5 },
    { id: 'seo-description', ok: Boolean(description), label: 'Meta description', value: description ? `${description.length} chars` : 'missing', weight: 12 },
    { id: 'seo-robots', ok: !hasNoIndex, label: 'Indexable (no noindex)', value: hasNoIndex ? robots : 'indexable', weight: 8 },
    { id: 'seo-canonical', ok: Boolean(canonical), label: 'Canonical link', value: canonical || 'missing', weight: 10 },
    { id: 'seo-viewport', ok: hasViewport, label: 'Mobile viewport', value: hasViewport ? 'device-width' : 'missing', weight: 10 },
    { id: 'seo-lang-dir', ok: Boolean(lang) && Boolean(dir), label: 'HTML lang & dir', value: `lang=${lang || '-'}, dir=${dir || '-'}`, weight: 5 },
    { id: 'seo-h1', ok: h1Count === 1, label: 'Single <h1> heading', value: String(h1Count), weight: 10 },
    { id: 'seo-img-alt', ok: imgsMissingAlt === 0, label: 'Images have alt text', value: `${imgTags.length - imgsMissingAlt}/${imgTags.length}`, weight: 5 },
    { id: 'seo-og', ok: Boolean(og.title && og.description && og.type), label: 'OpenGraph core tags', value: `${[og.title, og.description, og.type].filter(Boolean).length}/3`, weight: 10 },
    { id: 'seo-twitter', ok: Boolean(og.image || og.twitterCard), label: 'Social image / Twitter card', value: og.twitterCard || (og.image ? 'og:image' : 'missing'), weight: 5 },
    { id: 'seo-jsonld', ok: jsonLdCount > 0 && jsonLdInvalid === 0, label: 'Valid JSON-LD schema', value: jsonLdCount ? `${jsonLdCount} (${jsonLdTypes.slice(0, 3).join(', ') || 'ok'})` : 'none', weight: 5 }
  ];
  const seoScore = clampScore(seoChecks.reduce((s, c) => s + (c.ok ? c.weight : 0), 0));

  // ── 3. Accessibility Basics Score ──
  const a11yChecks = [
    { id: 'a11y-lang', ok: Boolean(lang), label: 'Document lang attribute', value: lang || 'missing', weight: 20 },
    { id: 'a11y-viewport', ok: !/user-scalable\s*=\s*no|maximum-scale\s*=\s*1(?:\.0)?\b/i.test(viewport), label: 'Zoom not disabled in viewport', value: viewport ? 'ok' : 'missing', weight: 15 },
    { id: 'a11y-alt', ok: imgsMissingAlt === 0, label: 'All images have alt attribute', value: `${imgTags.length - imgsMissingAlt}/${imgTags.length}`, weight: 25 },
    { id: 'a11y-landmarks', ok: hasMain && (hasHeader || hasNav), label: 'Semantic landmarks (main/header/nav)', value: `main=${hasMain}, header=${hasHeader}, nav=${hasNav}`, weight: 20 },
    { id: 'a11y-headings', ok: skippedHeadings === 0, label: 'Sequential heading order', value: skippedHeadings ? `${skippedHeadings} skip(s)` : 'ok', weight: 10 },
    { id: 'a11y-dup-ids', ok: duplicateIds === 0, label: 'No duplicate element IDs', value: duplicateIds ? `${duplicateIds} dup(s)` : '0', weight: 10 }
  ];
  const a11yScore = clampScore(a11yChecks.reduce((s, c) => s + (c.ok ? c.weight : 0), 0));

  // ── 4. Best Practices Score ──
  const bpChecks = [
    { id: 'bp-doctype', ok: hasDoctype, label: 'HTML5 doctype present', value: hasDoctype ? 'ok' : 'missing', weight: 15 },
    { id: 'bp-charset', ok: hasCharset, label: 'UTF-8 charset declared', value: hasCharset ? 'ok' : 'missing', weight: 15 },
    { id: 'bp-deprecated', ok: deprecatedTags === 0, label: 'No deprecated HTML tags', value: String(deprecatedTags), weight: 15 },
    { id: 'bp-blank-rel', ok: unsafeBlankLinks === 0, label: 'target="_blank" uses noopener', value: unsafeBlankLinks ? `${unsafeBlankLinks} unsafe` : 'ok', weight: 20 },
    { id: 'bp-mixed', ok: mixedContentUrls === 0, label: 'No insecure http:// asset links', value: mixedContentUrls ? `${mixedContentUrls} link(s)` : 'ok', weight: 20 },
    { id: 'bp-jsonld-valid', ok: jsonLdInvalid === 0, label: 'No malformed JSON-LD blocks', value: String(jsonLdInvalid), weight: 15 }
  ];
  const bpScore = clampScore(bpChecks.reduce((s, c) => s + (c.ok ? c.weight : 0), 0));

  const perfChecks = [
    { id: 'perf-blocking-js', ok: blockingScripts === 0, label: 'No render-blocking scripts', value: `${blockingScripts}/${externalScripts}`, weight: 1 },
    { id: 'perf-css-import', ok: cssImportCount === 0, label: 'No blocking @import in CSS', value: String(cssImportCount), weight: 1 },
    { id: 'perf-html-size', ok: htmlBytes <= budgetHtml, label: `HTML <= ${(budgetHtml / 1024).toFixed(0)} KB`, value: `${(htmlBytes / 1024).toFixed(1)} KB`, weight: 1 },
    { id: 'perf-css-size', ok: inlineStyleBytes <= budgetInlineCss, label: `Inline CSS <= ${(budgetInlineCss / 1024).toFixed(0)} KB`, value: `${(inlineStyleBytes / 1024).toFixed(1)} KB`, weight: 1 },
    { id: 'perf-js-size', ok: inlineScriptBytes <= budgetInlineJs, label: `Inline JS <= ${(budgetInlineJs / 1024).toFixed(0)} KB`, value: `${(inlineScriptBytes / 1024).toFixed(1)} KB`, weight: 1 },
    { id: 'perf-dom', ok: dom.nodeCount <= budgetNodes, label: `DOM nodes <= ${budgetNodes}`, value: `${dom.nodeCount} (depth ${dom.maxDepth})`, weight: 1 },
    { id: 'perf-img-dims', ok: imgsMissingDims === 0, label: 'Images declare width & height (CLS)', value: `${imgTags.length - imgsMissingDims}/${imgTags.length}`, weight: 1 },
    { id: 'perf-img-lazy', ok: imgTags.length <= 3 || imgsLazy > 0, label: 'Lazy loading on images', value: `${imgsLazy}/${imgTags.length}`, weight: 1 }
  ];

  // Prioritized recommendations
  const recommendations = [];
  const addRec = (priority, category, text) => recommendations.push({ priority, category, text });

  if (blockingScripts > 0) addRec('high', 'performance', `Add defer or async to ${blockingScripts} external <script> tag(s) to reduce render blocking.`);
  if (cssImportCount > 0) addRec('high', 'performance', `Remove ${cssImportCount} CSS @import rule(s) and inline or link stylesheets directly.`);
  if (imgsMissingDims > 0) addRec('medium', 'performance', `Add explicit width and height to ${imgsMissingDims} image(s) to prevent layout shift (CLS).`);
  if (imgTags.length > 3 && imgsLazy === 0) addRec('medium', 'performance', 'Add loading="lazy" decoding="async" to below-the-fold images.');
  if (htmlBytes > budgetHtml) addRec('medium', 'performance', `Rendered HTML is ${(htmlBytes / 1024).toFixed(1)} KB (target <= ${(budgetHtml / 1024).toFixed(0)} KB on ${device}).`);
  if (inlineStyleBytes > budgetInlineCss) addRec('low', 'performance', `Inline CSS is ${(inlineStyleBytes / 1024).toFixed(1)} KB; trim unused skin rules.`);
  if (inlineScriptBytes > budgetInlineJs) addRec('medium', 'performance', `Inline JS is ${(inlineScriptBytes / 1024).toFixed(1)} KB; split or defer non-critical code.`);
  if (dom.nodeCount > budgetNodes) addRec('medium', 'performance', `DOM has ${dom.nodeCount} nodes (target <= ${budgetNodes} on ${device}).`);
  if (largeDataImgs > 0) addRec('medium', 'performance', `Found ${largeDataImgs} large inline data: image(s) (>20 KB); serve as external assets.`);

  if (!title) addRec('high', 'seo', 'Add a descriptive <title> element.');
  else if (title.length < 15 || title.length > 70) addRec('low', 'seo', `Keep <title> between 15 and 70 chars (currently ${title.length}).`);
  if (!description) addRec('high', 'seo', 'Add <meta name="description"> for search result snippets.');
  if (hasNoIndex) addRec('high', 'seo', 'Remove noindex from <meta name="robots"> if this page should appear in search.');
  if (!canonical) addRec('high', 'seo', 'Include <b:include data="blog" name="all-head-content"/> to output a canonical link.');
  if (!hasViewport) addRec('high', 'seo', 'Add <meta name="viewport" content="width=device-width, initial-scale=1"/>.');
  if (h1Count === 0) addRec('medium', 'seo', 'Add one semantic <h1> heading for the main title.');
  else if (h1Count > 1) addRec('low', 'seo', `Use a single <h1> heading per page (found ${h1Count}).`);
  if (!og.title || !og.description) addRec('medium', 'seo', 'Add OpenGraph tags (og:title, og:description, og:type, og:image).');
  if (jsonLdCount === 0) addRec('low', 'seo', 'Add JSON-LD structured data (e.g., BlogPosting / WebSite) via postMetadataJSON.');
  if (jsonLdInvalid > 0) addRec('high', 'seo', `Fix ${jsonLdInvalid} malformed JSON-LD structured data block(s).`);

  if (imgsMissingAlt > 0) addRec('medium', 'accessibility', `Add alt attributes to ${imgsMissingAlt} image(s).`);
  if (!hasMain) addRec('low', 'accessibility', 'Wrap main page content in a semantic <main> landmark.');
  if (skippedHeadings > 0) addRec('low', 'accessibility', `Avoid skipping heading levels (${skippedHeadings} jump(s) found).`);
  if (duplicateIds > 0) addRec('medium', 'accessibility', `Fix ${duplicateIds} duplicate HTML id attribute(s).`);

  if (unsafeBlankLinks > 0) addRec('medium', 'bestPractices', `Add rel="noopener noreferrer" to ${unsafeBlankLinks} target="_blank" link(s).`);
  if (mixedContentUrls > 0) addRec('high', 'bestPractices', `Replace ${mixedContentUrls} insecure http:// asset URL(s) with https://.`);
  if (deprecatedTags > 0) addRec('low', 'bestPractices', `Replace ${deprecatedTags} deprecated HTML tag(s) with modern CSS.`);

  return {
    localEstimate: true,
    device: isMobile ? 'mobile' : 'desktop',
    path,
    scores: {
      performance: perfScore,
      seo: seoScore,
      accessibility: a11yScore,
      bestPractices: bpScore
    },
    vitals: {
      fcpMs: estFcpMs,
      lcpMs: estLcpMs,
      cls: estCls,
      tbtMs: estTbtMs
    },
    sizes: {
      xmlBytes,
      htmlBytes,
      inlineStyleBytes,
      inlineScriptBytes,
      externalScripts,
      blockingScripts,
      asyncOrDeferScripts,
      externalStylesheets,
      preconnectCount,
      preloadCount
    },
    dom,
    seo: {
      title, titleLength: title.length, description, descriptionLength: description.length,
      canonical, robots, hasNoIndex, hasViewport, lang, dir,
      h1Count, skippedHeadings, wordCount,
      internalLinks, externalLinks, emptyHrefLinks,
      images: imgTags.length, imgsMissingAlt, imgsMissingDims, imgsLazy, imgsAsyncDecode
    },
    openGraph: og,
    structuredData: { jsonLdCount, jsonLdInvalid, types: [...new Set(jsonLdTypes)] },
    stats: { cssImportantCount, cssImportCount, hasFontDisplaySwap, deprecatedTags, unsafeBlankLinks, mixedContentUrls, duplicateIds, hasFooter },
    checks: {
      performance: perfChecks,
      seo: seoChecks,
      accessibility: a11yChecks,
      bestPractices: bpChecks
    },
    recommendations
  };
}
