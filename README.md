<div align="center">
  <img src="docs/assets/oauth-logo.png" alt="Blogger Local Studio" width="96" height="96" />
  <h1>Blogger Local Studio</h1>
  <p><strong>Build locally. Preview confidently. Publish when ready.</strong></p>
  <p>An independent, local-first development workspace for Blogger themes.</p>
  <p>
    <a href="https://github.com/elhizazi1/Blogger-Local-Studio/releases"><img alt="Releases" src="https://img.shields.io/github/v/release/elhizazi1/Blogger-Local-Studio?style=flat-square&amp;color=299e94&amp;label=release" /></a>
    <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/License-MIT-299e94?style=flat-square" /></a>
    <img alt="Node.js 20.11+" src="https://img.shields.io/badge/Node.js-20.11%2B-299e94?style=flat-square&amp;logo=node.js&amp;logoColor=white" />
    <img alt="Android and Desktop" src="https://img.shields.io/badge/Android%20%2F%20Desktop-299e94?style=flat-square&amp;logo=android&amp;logoColor=white" />
    <a href="https://www.npmjs.com/package/blogger-local-studio"><img alt="npm version" src="https://img.shields.io/npm/v/blogger-local-studio?style=flat-square&amp;color=299e94&amp;logo=npm&amp;label=npm" /></a>
    <a href="https://www.npmjs.com/package/blogger-local-studio"><img alt="npm monthly downloads" src="https://img.shields.io/npm/dm/blogger-local-studio?style=flat-square&amp;color=299e94&amp;label=npm%20downloads" /></a>
  </p>
  <p>
    <a href="https://studio.siwane.xyz/"><strong>Website</strong></a> ·
    <a href="https://github.com/elhizazi1/Blogger-Local-Studio/releases"><strong>Download</strong></a> ·
    <a href="https://www.npmjs.com/package/blogger-local-studio"><strong>npm</strong></a> ·
    <a href="docs/USER-GUIDE.md">User guide</a> ·
    <a href="README.ar.md">العربية</a>
  </p>
</div>

![Actual Blogger Local Studio desktop preview using an original demo theme](docs/assets/desktop.webp)

## A full workspace, on your own device

Design and test Blogger XML templates without installing them on a live blog. Import your own authorized template, work with local content, inspect the result, and export when you are ready. No Google account is required for local editing.

| Workspace | What you can do |
| --- | --- |
| **Preview** | Browse home, article, page, label, archive, search and error routes on desktop, tablet or phone. |
| **Visual layout** | Drag supported widgets, edit their settings, duplicate or hide them, and use full-screen touch zoom. |
| **Appearance** | Customize authored theme variables with a color wheel, exact color values, font and numeric controls, undo/redo and backups. |
| **XML editor** | Highlight XML, CSS and JavaScript, search tags, jump to lines, wrap long code and validate before exporting. |
| **Posts & pages** | Create local drafts in Compose or HTML, inspect unsaved previews, and manage content and metadata separately from the public blog. |
| **Developer tools** | Inspect feeds, resources, local performance and SEO estimates; manage independent projects, backups, plugins and language packs. |
| **Blogger account** | Optionally connect Google to import selected blog content and use supported Blogger API operations. |

<div align="center">
  <img src="docs/assets/mobile.webp" alt="Mobile XML editor in dark mode with syntax highlighting" width="280" />
  <img src="docs/assets/editor-mobile.webp" alt="Arabic mobile post editor with unified toolbar icons" width="280" />
  <p><em>Actual mobile Studio views · Dark and light · English and Arabic</em></p>
</div>

## Get started

Requires **Node.js 20.11+**. Use a supported LTS release. Studio itself has no external npm dependencies.

### Option 1 · Installation via npm (recommended)

Install the [official public npm package](https://www.npmjs.com/package/blogger-local-studio) globally. No npm account or GitHub sign-in is required to install it.

```sh
npm install -g blogger-local-studio
bls --version
```

From your project directory, start Studio with an existing Blogger XML template, or initialize a new project:

```sh
bls init
bls start
```

If your directory already contains a template, use `bls start` directly. See the [CLI guide](docs/PROJECT-CLI.md) for template selection and advanced options.

Open **http://127.0.0.1:4173/** to begin. To update Studio later, run `npm install -g blogger-local-studio@latest`.

### Option 2 · Source ZIP

Download the clean source ZIP from [GitHub Releases](https://github.com/elhizazi1/Blogger-Local-Studio/releases), extract it into a new directory, and launch:

```sh
npm start
```

Open **http://127.0.0.1:4173/** in your browser. The default mode is offline and loopback-only. Explore the six original demonstration themes and fictional articles, or import your own Blogger XML.

### Option 3 · GitHub Releases & GitHub Packages

Download the release tarball into your current directory:

```sh
npm install -g ./blogger-local-studio-1.0.0.tgz
bls --version
```

From an independent project folder, initialize a starter theme or use your existing Blogger XML:

```sh
bls init
bls start
```

Use the [CLI guide](docs/PROJECT-CLI.md) for existing templates, selecting project folders, port changes and browser-based local file management. The scoped registry package is intended for distribution through [GitHub Packages](https://github.com/elhizazi1/Blogger-Local-Studio/pkgs/npm/blogger-local-studio); registry authentication is required. The direct release tarball works without GitHub registry sign-in.

### Android · RawanIDE and Termux

[RawanIDE](https://github.com/elhizazi1/RawanIDE) is an optional Android companion with project editing, a Termux-assisted terminal and local browser preview. [Download RawanIDE](https://github.com/elhizazi1/RawanIDE/releases), install Node.js in Termux, then run Studio using the same commands above. Use your system browser for Google account authorization. A project in the Termux home directory does not require root or shared-storage permission.

## Local first, connected when needed

```sh
npm run start:online
# or: bls start --online
```

Connect an authorized Google account in Developer Tools → Blogger account when you need to import or manage a selected hosted blog. The public OAuth client is preconfigured; an API key or personal Client Secret is not required for the standard sign-in flow. Tokens stay in your private user home. The Blogger API does not provide the original remote XML, writable search description or custom permalink; use Blogger's own theme backup and editor for those operations.

Local publish buttons **do not publish to Blogger**. Use the separate authorized Blogger tools for live actions. Third-party hosted services need their own network access and may not behave exactly as on Blogger.

## Documentation

| Guide | Contents |
| --- | --- |
| [User guide](docs/USER-GUIDE.md) · [العربية](docs/USER-GUIDE.ar.md) | Explore the complete Studio workflow and known limitations. |
| [CLI & project folders](docs/PROJECT-CLI.md) | Install globally, manage independent projects, import and export. |
| [Safe upgrades](docs/UPGRADING.md) | Update the engine without overwriting your work. |
| [Template compatibility](docs/COMPATIBILITY.md) | Reproducible template tests and platform limitations. |
| [Plugin SDK](docs/PLUGIN-SDK.md) | Build permission-scoped, local extensions. |
| [Language packs](docs/LANGUAGE-PACKS.md) | Translate the interface and share additional languages. |
| [Changelog](CHANGELOG.md) | Review release changes. |

## Build with the community

Contributions are welcome: template compatibility reports, new language packs, plugins, accessibility fixes, documentation and runtime improvements. Start with [Contributing](CONTRIBUTING.md) or [open an issue](https://github.com/elhizazi1/Blogger-Local-Studio/issues/new/choose).

```sh
npm run check
npm test
npm run verify:gallery
npm run verify:templates
```

Studio implements a broad subset of Blogger's template language; successful local validation is not a guarantee of universal compatibility or acceptance by Google's hosted service. Test exported themes on a separate Blogger test blog before replacing a production theme. Do not redistribute commercial templates or share private blog data and OAuth tokens.

<div align="center">
  <strong>Made for Blogger developers · Built by Siwane</strong>
  <p><a href="https://studio.siwane.xyz/">Website</a> · <a href="SUPPORT.md">Support</a> · <a href="SECURITY.md">Security</a> · <a href="https://studio.siwane.xyz/privacy.html">Privacy</a> · <a href="https://studio.siwane.xyz/terms.html">Terms</a></p>
  <p>Released under the <a href="LICENSE">MIT license</a>. See <a href="THIRD_PARTY_NOTICES.md">third-party notices</a>. Blogger is a trademark of Google; this is an independent project.</p>
</div>
