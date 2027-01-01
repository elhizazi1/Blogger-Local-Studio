<div align="center">
  <img src="docs/assets/oauth-logo.png" alt="Blogger Local Studio" width="96" height="96" />
  <h1>Blogger Local Studio</h1>
  <p><strong>Build locally. Preview confidently. Publish when ready.</strong></p>
  <p>Siwane · v1.0.0</p>
  <p>
    <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/License-MIT-299e94?style=flat-square" /></a>
    <img alt="Node.js 20.11+" src="https://img.shields.io/badge/Node.js-20.11%2B-299e94?style=flat-square&amp;logo=node.js&amp;logoColor=white" />
    <img alt="Local-first" src="https://img.shields.io/badge/Local-first-299e94?style=flat-square" />
    <img alt="Android and Desktop" src="https://img.shields.io/badge/Android%20%2F%20Desktop-299e94?style=flat-square&amp;logo=android&amp;logoColor=white" />
  </p>
  <p>
    <a href="https://studio.siwane.xyz/"><strong>Website</strong></a> ·
    <a href="https://github.com/elhizazi1/Blogger-Local-Studio/releases"><strong>Releases & downloads</strong></a> ·
    <a href="https://github.com/elhizazi1/Blogger-Local-Studio/packages">GitHub Packages</a> ·
    <a href="README.ar.md">العربية</a>
  </p>
  <p><a href="https://studio.siwane.xyz/privacy.html">Privacy</a> · <a href="https://studio.siwane.xyz/terms.html">Terms</a></p>
</div>

![Blogger Local Studio desktop interface](docs/assets/desktop.webp)

A local, independent development environment for Blogger XML themes. Preview, customize, validate, edit and organize themes before installing them on Blogger. The Studio is designed for desktop browsers and Android phones, including Termux.


## Quick start

1. Install Node.js 20.11 or newer (a supported LTS version is recommended).
2. Extract this ZIP into a **new directory**.
3. Open a terminal in that directory and run:

   ```sh
   npm start
   ```

   No npm dependency installation is required.

4. Open http://127.0.0.1:4173/ and choose Studio or Preview. The default mode is offline and loopback-only. On Termux, the same command and address work from your phone's browser.

### Develop from an Android phone

[**RawanIDE**](https://github.com/elhizazi1/RawanIDE) is a convenient companion for editing the project, running Studio through its Termux integration, and viewing the local server in the built-in live preview. [Download RawanIDE for Android](https://github.com/elhizazi1/RawanIDE/releases). Configure Node.js in your Termux environment first; for Google account authorization, use the system browser. RawanIDE is optional: any compatible terminal and browser work.

A fresh installation provides the white starter and five original Studio gallery themes inspired by common Blogger families. It includes ten fictional, bilingual demonstration articles and local SVG images. You can explore a demo before importing your own authorized XML template. Third-party commercial themes are not distributed.

Stop the server with Ctrl+C. If port 4173 is already in use, select another port, for example `PORT=4180 npm start` on Bash or `$env:PORT=4180; npm start` in PowerShell.

<div align="center">
  <img src="docs/assets/mobile.webp" width="280" alt="Actual Studio interface on a mobile viewport" />
  <p><em>Actual Studio interface on a mobile viewport</em></p>
</div>

## What you can do

- Preview the home, post, static page, search, label, archive and error pages with mobile, tablet and desktop sizes.
- The visual layout opens by default and follows the active theme’s section geometry, including supported layout CSS, header, columns, sidebar and footer. Use the eye to hide/show widgets; the pencil opens a type-specific dialog without leaving the layout. Add eligible widgets from the illustrated catalog, configure them, then confirm the local write. The layout respects explicit authored layout direction and hidden section headings while maintaining consistent widget heights, readable labels and controls on narrow screens. Full-screen mode fits the layout automatically and supports pinch zoom and touch panning without changing the section geometry. It hides the view switch and zoom toolbar, leaving compact save and exit controls. The regular layout retains its fit and zoom controls. Switch to the widget outline for moving or reordering widgets. Save staged edits with revision protection and backups.
- Customize supported theme variables in their authored groups, with bounded sliders, font controls, color/opacity controls and an isolated live draft preview on wide desktop screens. Phones use a focused editor without the embedded preview. Ungrouped skins are organized by their declared variable types; authored groups take priority. For CDATA-based skins, add CSS in a separate managed block without modifying the original declarations. Inspect resource availability, feed output and rendering context. Undo/redo up to 100 edits in the current appearance session; changes remain staged until Save Appearance. History survives successful saves, but resets on reload or template/project switch. Restore before last appearance save restores the whole pre-save XML after confirmation; later XML or layout changes block quick recovery. Older unbound backups require explicit full-file consent. The current XML is saved in history before a restore.
- Edit XML with adjustable text size, word wrap, line numbers and line navigation.
- Check XML compatibility, compare and restore backups, and export the active template.
- Under Templates, reset to the white default or apply the minimal cleaning template after confirmation. Both preserve blog data and back up the active XML. Download the standalone cleaning XML without applying it; its empty preview is intentional. Blogger may retain hosted widgets when switching themes, so back up your live theme and verify the result on a test blog before using it there.
- Manage mock posts, pages, comments and separate local workspaces. Deleting a saved project requires confirmation and never deletes a hosted Blogger blog. Deleting the active project detaches auto-sync but leaves the current local working copy intact. Saved projects keep independent template, layout, appearance, history and content recovery records; ambiguous shared backups from older versions are retained on disk rather than restored into a different project.
- Use developer tools for local SEO and performance estimates, modular theme builds, and isolated local plugins. Import and manage ZIP/folder packages using the [Plugin SDK v1](docs/PLUGIN-SDK.md).

The Arabic and English interface and preview language settings are independent. Imported content is not silently translated or overwritten when a template is switched. Third-party page-translation widgets need Online mode and their upstream service. Their configured language list remains identifiable while the service loads; the Studio does not simulate translations or weaken preview isolation. The page Header uses the active blog title according to Blogger’s widget data contract.

## Local posts and pages

Open **Posts & Pages** from the Studio menu. Choose Posts or Pages, search/filter the list, then select an item or choose New. The focused editor supports Compose and HTML views, basic formatting, labels, permalink, draft/published status, and (for posts) date/time, author, featured-image URL and comment options. Both editors also support a local search description. An automatic Blogger-style permalink is generated if you leave the field blank. Existing advanced/custom HTML remains in HTML view to avoid losing markup; Compose supports safe, simple formatting and plain-text paste. Images can be inserted by URL in HTML view. Existing metadata is preserved unless explicitly edited.

**Save draft**, **Publish locally**, **Update locally**, and **Revert to draft** affect only the local project's data. Use Preview to render unsaved content with the current template as a static, isolated snapshot (no external links, resources or scripts). It is not a full interactive preview; save locally to use the usual preview. There is no Google-native media upload/picker, map or AI composer in the local editor. For hosted Blogger account publishing, use Developer Tools → Blogger account; the remote API capabilities and limitations are separate.

## Community language packs

Open **Settings → Language packs** to download the complete translation template. Translate every key, preserve its placeholders, and import the JSON. The Studio checks completeness before installation, switches both selectors immediately, and supports sharing or removing installed packs. Language packs are data only: they cannot execute scripts. [Learn how to contribute a language](docs/LANGUAGE-PACKS.md).

The live XML editor offers optional local syntax highlighting for XML and explicit CSS/JavaScript regions, and supports literal, case-sensitive search for tags and text, selects exact matches with previous/next navigation and a match counter, and retains the go-to-line, word wrap and font-size controls. Highlighting is limited to the visible area and nearby lines for responsive scrolling on large themes. Search and highlighting never modify the XML.

## Networking and privacy

`npm start` is offline by default. `npm run start:online` opts in to external requests for public Blogger blog import and optional Google OAuth / Blogger API integration. Google OAuth is preconfigured: open Studio in your system browser, select Google sign-in, choose your account, grant Blogger access, and fetch your blogs. No personal API key, Client Secret or Firebase is required. The default OAuth app is published under the verified consent name **Siwane Blogger Local Studio**. Advanced settings support custom clients. Tokens stay in the private user home under ~/.bls-studio/auth/ for both source ZIP and installed CLI workflows, and are excluded from releases. Previous project-local .bls-auth/ credentials are not copied or removed automatically; sign in again after upgrading a legacy source installation, and keep any old auth files private. If a writable private home is unavailable, offline local editing remains available without account connection.

Fetch your blogs, then search or select a compact blog card to open only that blog’s tools. Cards display post, page and comment counts. Comment counts load progressively using ID-only API pages (up to five pages of 100); `+` indicates a lower bound and `—` an unavailable count. Confirm **Import this blog** to import the selected blog’s content into your local project, with a backup of previous content and no change to the active XML or hosted blog. Post, page and comment tabs load on demand and support pagination. Authenticated imports require complete results within 5,000 items per list and a combined 20 MiB content budget; an interrupted or incomplete import leaves the current local data intact. Public feed imports report when optional feeds are unavailable.

The selected blog's **Import original theme (XML)** section opens the Theme page for the selected blog ID using the administrator's browser sign-in, not OAuth API access. Use Backup → Download ([Blogger instructions](https://support.google.com/blogger/answer/41387)). Choose the resulting XML in Studio, inspect it and confirm the local import. Import the XML once per project; content refreshes do not change the local theme.

`npm run start:lan` allows previewing on your local network; the administrative API remains loopback-only unless the maintainer deliberately enables LAN management. Blogger account operations and local project-file management remain restricted to loopback. Keep the administrative API local and do not expose the server to the internet.

In Developer Tools → Projects & Plugins, the Tool shortcuts view opens existing built-in tools in their own sections, while Studio plugins install disabled, require explicit permission approval, and run in an isolated frame. Install the Theme Stats example directly to inspect the active XML, or import a plugin ZIP/folder. The library stores ZIP archives separately. See the [Plugin SDK guide](docs/PLUGIN-SDK.md) for semantic icon keys, permitted read-only capabilities and security limits.

The selected blog has compact HTML editors with formatting tools and confirmed draft/publish actions. Posts support existing and new labels, optional publication date, reader-comment settings and geographic location. Draft posts can be scheduled for a future date; pages support draft, publish and revert. Updates use PATCH to preserve metadata not being edited. Label suggestions load only when needed, with bounded requests without post bodies. The [official Blogger API](https://developers.google.com/blogger/docs/3.0/reference) does not expose writable search-description or custom-permalink fields. Prepare and copy a search description for manual entry in Blogger; Studio does not send these fields. Loading indicators and retry controls remain near the relevant panel, and floating notifications appear above navigation in both mobile and desktop layouts. If a write times out, refresh the remote list before retrying because the operation may already have completed.

Untrusted preview documents run in an opaque browser sandbox, separate from the administrative API. Some browser storage or third-party hosted features cannot behave exactly as on Blogger. Resource downloading is bounded, and public-import URLs resolving to private or local addresses are refused. Always keep backups and import only templates you are authorized to test.

## Verification and known limits

```sh
npm run check
npm test
npm run verify:gallery
npm run verify:templates
```

See [template compatibility and reproducible verification](docs/COMPATIBILITY.md) for the independent test corpus and known limits.

The local renderer implements a broad subset of Blogger's template system. Google-hosted scripts, encrypted/proprietary features, Dynamic Views and online-only services may require the actual Blogger platform. The local SEO/performance scores are estimates rather than a Lighthouse run. Successful local validation does not guarantee that Google will accept or fully render the theme.

The code is MIT licensed. See [third-party notices](THIRD_PARTY_NOTICES.md). Blogger is a trademark of Google; this project is independent.

### Local Plugin Library

Open **Developer Tools → Plugin Library** to archive plugin ZIPs without installing them. Add multiple ZIPs, import a ZIP folder, or copy packages into the automatically created `plugin-library/` directory and refresh. Direct ZIP installation also retains the original archive. Installed plugins and archives can be deleted independently. Export the library as a ZIP, extract it, then import the extracted folder to restore. Plugins always require explicit permission review before activation. See [Plugin SDK](docs/PLUGIN-SDK.md) for limits.

### Install the CLI once, use any project folder

Install the local release tarball using `npm install -g ./blogger-local-studio-1.0.0.tgz`, or download it from [Releases](https://github.com/elhizazi1/Blogger-Local-Studio/releases). The [GitHub Packages](https://github.com/elhizazi1/Blogger-Local-Studio/packages) registry variant is scoped as `@elhizazi1/blogger-local-studio`; GitHub authentication is required for registry installation even when public. See the [CLI guide](docs/PROJECT-CLI.md). In a directory containing a Blogger XML file, run `bls start` (or `bls start --online`). An empty folder can be initialized with `bls init`. Choose a particular XML using `--theme "file.xml"`. In Termux's home directory no root or Android shared-storage permission is needed. The Local project files panel imports XML, plugin ZIP/folders and Studio JSON and exports directly into the project without a browser file picker. See the [CLI and project folder guide](docs/PROJECT-CLI.md).


For an existing installation, see the [safe upgrade guide](docs/UPGRADING.md) before replacing files or reinstalling the CLI.

Before distribution, see the [release checklist](docs/RELEASE-CHECKLIST.md).

### Visual widget placement

Use a widget’s move handle (or **Move widget** in its editor) to choose the target section and exact insertion position. Enable **Override Blogger restrictions locally** to move locked widgets or use closed/full sections. Changes to placement are staged until Save Layout; new widgets are explicitly saved locally on addition. The original Blogger constraint attributes remain intact, and Blogger may reject incompatible XML when uploaded. Studio does not publish these local edits automatically.

In either Visual Layout or Widget list, use **Add widget** in an eligible section. Open a widget’s settings with the pencil and select **Duplicate widget** to copy its saved configuration into that section, subject to its capacity or explicit local override. The copied widget is unlocked. To remove a widget, choose **Delete widget**. Confirm the local deletion; the previous XML is backed up and can be recovered using Restore Layout. Locked widgets remain protected from deletion, even in local placement override mode.

### Isolated Google translation preview

If a trusted Blogger template already has a Google Translate control, start Studio in Online mode and choose **Prepare translation preview** from Preview. Read the consent notice, then open the separate read-only link. It expires after 30 minutes and does not replace the normal isolated embedded preview. The snapshot excludes private, draft, scheduled and unverified entries. For a private or authenticated-imported blog whose public visibility is not verified, Studio offers a separate demo-content preview instead.

Google's scripts can access rendered preview content and send it to the hosted translation service, including local content that may not actually have been published on Blogger. Do not use a template containing sensitive information. Other external resources are restricted in this mode; approved bundled libraries and unchanged assets referenced by public-status content may be served. Google Translate availability depends on the external service. Stop translation preview from Studio to close the listener, or close Studio. No live Blogger write occurs.
