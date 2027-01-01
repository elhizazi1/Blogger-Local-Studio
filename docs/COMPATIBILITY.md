# Template compatibility

Blogger Local Studio provides a local XML renderer and editing workspace. It is not Google's Blogger service, and local success is not a guarantee that a template will be accepted or behave pixel-identically on Blogger.

## Verified coverage

The 1.0.0 validation matrix includes the six built-in Studio templates, reference fixtures, and independent third-party themes. Checks cover home, post, page, search, label, archive and not-found routes across desktop, mobile and Studio-frame modes.

The independent test corpus consists of original, publicly licensed source templates. No third-party template is redistributed with Studio.

| Template | Pinned upstream XML | License |
|---|---|---|
| Coding UI | [Source](https://github.com/codingtuto/Coding-UI/blob/a0863f1e8d5c20c5a529a99644f27d60c5d042a2/coding-ui.xml) | MIT |
| Coding UI v1.2 | [Source](https://github.com/codingtuto/Coding-UI/blob/a0863f1e8d5c20c5a529a99644f27d60c5d042a2/coding%20ui%20V1.2.xml) | MIT |
| Ember | [Source](https://github.com/puikinsh/Ember-Blogger-Template/blob/9b2cc02289dcee2905bee790418ba4b33df08e50/Ember-Blogger-Template.xml) | GPL-3.0 |
| Phoenix | [Source](https://github.com/mikites8-source/phoenix-blogger-theme/blob/594453cbb2aadc0cce6fa7da6b6b88bd4f470113/source/theme.xml) | MIT |
| Simplify | [Source](https://github.com/puikinsh/Simplify-Blogger-Template/blob/ea2eacfbf6edb17cfaa98d1453c2914d0c16d8c2/Simplify-Blogger-Template.xml) | GPL-3.0 |
| Aurora | [Source](https://github.com/Modracx/Blogger-Themes/blob/587bc416e130f99f8962f2a5c7d46449e28c4ecc/theme-aurora.xml) | MIT |
| Paper | [Source](https://github.com/Modracx/Blogger-Themes/blob/587bc416e130f99f8962f2a5c7d46449e28c4ecc/theme-paper.xml) | MIT |
| Brutalist | [Source](https://github.com/Modracx/Blogger-Themes/blob/587bc416e130f99f8962f2a5c7d46449e28c4ecc/theme-brutalist.xml) | MIT |
| Glass | [Source](https://github.com/Modracx/Blogger-Themes/blob/587bc416e130f99f8962f2a5c7d46449e28c4ecc/theme-glass.xml) | MIT |
| Minimal (Colorlib) | [Source](https://github.com/puikinsh/Minimal-Blogger-Template/blob/bb692aa87204a576e83a831a882bd66b155c7879/Minimal-Blogger-Template.xml) | GPL-3.0 |
| Cyber Grid | [Source](https://github.com/singhmaxank/Free-Blogger-Themes/blob/cc14a9a5806f4621df594e4cec9b8ed4d3a9c22c/theme-cyber-grid.xml) | MIT |
| Gamer HUD | [Source](https://github.com/singhmaxank/Free-Blogger-Themes/blob/cc14a9a5806f4621df594e4cec9b8ed4d3a9c22c/theme-gamer-hud.xml) | MIT |

The compatibility corpus includes twelve source XML variants from seven upstream repositories, with license files verified at the pinned revisions. The original eight variants are joined by Coding UI v1.2, Brutalist, Glass and Gamer HUD. The strict external-corpus regression procedure imports each original XML and verifies 21 local HTTP previews and byte preservation per file (252 cases across twelve files). Separate editing and project tests verify blog settings, article/page editing, layout, customization, export, backups and re-import. Browser verification is a separate check from HTTP rendering. The browser workflow renders home, article and static page at 1440px and 390px. Themes that define Blogger skin variables can use Theme Designer. For themes using plain CSS variables without Blogger definitions (such as Cyber Grid), use the raw XML editor and revalidate before export. Themes may contain their own JavaScript, hard-coded demo content or online dependencies. Coding UI includes malformed authored JavaScript and assumptions about Blogger-hosted related-content services; renderer success does not fix such original script defects. Cyber Grid’s original contact section has horizontal overflow on a 390px screen; this is not forcibly corrected in exported theme code.

The [pinned corpus manifest](compatibility-corpus.json) records source paths, bytes and SHA-256 hashes for reproducibility. It contains no template source.

## Test a template

Use an original XML file that you are authorized to test:

```sh
npm run verify:downloads -- /path/to/theme.xml
```

The command imports each file into an isolated temporary workspace, exercises the routes, and checks that the original file is unchanged. To inspect the actual appearance and interactive behavior, open Studio, import the file, and try the Preview, Layout, and Customize panels. Upload an exported theme to an independent Blogger test blog before applying it to a live site.

Share your results through the [template compatibility issue form](https://github.com/elhizazi1/Blogger-Local-Studio/issues/new?template=compatibility.yml). Reports from different devices and theme families are welcome even when the result is a failure. Link to authorized public sources rather than uploading third-party commercial XML.

## Known limits

- Offline previews do not run arbitrary remote dependencies, advertisements, tracker scripts, or Blogger-hosted services. The hosted comment form is replaced with a local availability notice; local content and comments can still be managed in Studio.
- The official full jQuery 3.x core is mapped to the bundled 3.7.0 build for preview only. Export preserves the imported theme's dependency declarations. Pinned AOS, Bootstrap, Swiper and Font Awesome assets are also available locally; see [third-party notices](../THIRD_PARTY_NOTICES.md). Unbundled libraries can require an explicitly connected preview (`npm run start:online -- --cdn-scripts`), and some may still be unavailable.
- The browser preview is deliberately sandboxed away from Studio's administrative endpoints. Storage and cookies are local temporary stand-ins, not Blogger account sessions.
- Some theme-specific scripts, proprietary widgets and hosted platform data cannot be recreated locally. Successful rendering does not establish universal compatibility.
- Ordinary preview listings, feeds, labels and archives exclude drafts, private and scheduled posts. To inspect an unpublished local post or page individually, append `?preview=1` to its exact local permalink. This is a local development workflow, not an authentication mechanism.
- Real Google OAuth and publishing require the owner's own authorized test blog; do not use a production blog for first-time validation.
