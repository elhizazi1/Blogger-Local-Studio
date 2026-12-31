# Blogger Local Studio CLI and project folders

Blogger Local Studio can be installed once and started from a regular project directory rather than copying the Studio engine into every project. It requires Node.js 20.11+ and npm. On Termux, projects in the app's own home directory do not require Android shared-storage permission or root. Studio does not grant access to otherwise inaccessible files.

## Install once

From a directory containing the official release package:

```sh
npm install -g ./blogger-local-studio-1.0.0.tgz
```

The local package has no external dependencies. `bls --version` identifies the installed release. Use your user-writable npm prefix. A system-wide Linux prefix may require administrator access; use a user-owned npm prefix instead. Termux normally uses its own writable prefix.

Download the tarball from [GitHub Releases](https://github.com/elhizazi1/Blogger-Local-Studio/releases), which does not require registry authentication. A local install does not publish anything to npm or Blogger.

### GitHub Packages (authenticated alternative)

For users who already use GitHub Packages, configure the `@elhizazi1` scope for `https://npm.pkg.github.com`, authenticate with a classic personal access token that has `read:packages`, and install `@elhizazi1/blogger-local-studio@1.0.0`. Do not paste your token into a shared project or repository. Follow [GitHub’s npm registry instructions](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-npm-registry). The direct release tarball is recommended for anonymous installation.

For an integrated Android workspace, [RawanIDE](https://github.com/elhizazi1/RawanIDE/releases) combines project editing, a Termux-assisted terminal and local browser previews. Install Node.js in Termux and run Studio from your chosen project. Use the system browser for Google authorization.

## Existing theme

Open a project folder containing a Blogger XML file. Start:

```sh
bls start
```

The CLI prefers `theme.xml` (or a previously selected theme), recognizes a single XML file regardless of its filename, and asks for an explicit choice if several XMLs are ambiguous.

```sh
bls start --theme "My Blogger Theme.xml"
bls start --project "/path/to/blog-project" --theme "theme.xml"
```

Use `bls start --online` for public URL import and Google authorization. Start in offline mode by default. In an empty folder run `bls init` to create an original starter theme, then `bls start`. Existing themes are never overwritten by initialization. `PORT=4180 bls start` selects another port. The ZIP's existing `npm start` workflow still works.

## Work with local files from the browser

The **Developer Tools → Projects and Plugins → Local project files** panel shows files in the selected project root and conventional folders such as `imports/`, `themes/`, `templates/`, `content/`, `posts/`, `pages/`, `plugins/`, and `exports/`. No browser-level file permission or direct browsing of Android private storage is needed. The server lists only supported candidates; it never executes filesystem content.

- **Theme XML:** import a selected local XML file after confirmation. Studio replaces the active project theme, keeping the previous XML in history. The selected original import file is not modified. External editor saves to the active XML are reflected in preview.
- **Plugin ZIP or unpacked SDK folder:** save the package to the library, or install it (disabled by default). Permission review and explicit activation are still required. The source package remains in the project.
- **Posts and pages:** import Studio JSON exports (or a correctly shaped `posts.json` / `pages.json` array). Merge by stable ID and URL; duplicates and conflicts are skipped, not silently overwritten.
- **Content backup:** restore a complete Studio JSON blog backup after confirmation. This replaces local content only, never the hosted Blogger blog. Previous content is retained as a local backup and selectable in the panel.
- **Export:** theme XML, posts JSON, pages JSON, full content JSON, or plugin-library ZIP. Files are written to `exports/` in the selected project with unique filenames; existing exports are not overwritten. JSON exports include metadata and a manifest of local images, stored in the companion `exports/assets/` folder. Copy that folder alongside the JSON when transferring a content export. Missing local assets are reported. Extract a plugin-library backup into `imports/` to restore its individual packages.
- Source XML, plugin and content operations are bounded (5 MiB XML, 2 MiB plugin ZIP, 20 MiB content JSON, 5,000 items per list, up to 400 local image files and 256 MiB total image export). Oversize, invalid, stale, symlinked or escaping files are rejected. The project file interface remains loopback-only even with LAN preview enabled.

## Directory layout

```text
my-blog/
├── theme.xml                  # active Blogger XML; edit with any local editor
├── imports/                   # optional XML, ZIP, plugin folders, Studio JSON
├── exports/                   # generated exports and companion assets
└── .bls/                      # local content, images, history, workspaces, library
    ├── project.json            # remembers the selected theme
    ├── fixtures/
    ├── plugins/
    └── plugin-library/
```

The engine stays in the npm installation. Each selected folder has independent content, working data, backups, plugins and archives. The authenticated Google account configuration is shared through the user's private home directory `~/.bls-studio/auth/`, not placed into shared-storage project folders. Source-ZIP startup now uses the same private home directory. Legacy project-local .bls-auth/ files are neither migrated nor deleted automatically; sign in again if they were used. Offline local editing can proceed without a writable private home, but account connection requires private writable storage. A Google OAuth client is preconfigured; public account access depends on its Google audience status.

Local data and exports may contain drafts and private blog content. Studio creates a local .gitignore in its state and export directories; review exports before sharing or moving them into version control. A public site may provide its content via feeds, but the original Blogger theme XML is available only as a separate theme backup in Blogger (the official Blogger API does not expose the original XML). Import that XML separately.

## Saved-project recovery records

Each named saved project stores its own template/import, layout, appearance, history and content recovery records in its `.bls-workspaces/<id>/.recovery/` directory (under `.bls/` for CLI project folders). Switch to the project that owns a recovery record before restoring it. Switching projects no longer treats the outgoing template as the incoming project's import backup. The original unsaved project keeps its previous recovery locations; an unsaved working copy also gets a checkpoint before switching to a different saved project. Deleting an active named project retains its working XML/content but starts a new detached recovery scope.

Older Studio versions shared a single recovery history between saved projects. Because those files did not identify their original project, the upgrade leaves them untouched on disk rather than copying them into a named project's restore list. If an older backup is needed, inspect its contents and import it explicitly into the intended project. Never delete the old backup files until confirming they are no longer needed.
