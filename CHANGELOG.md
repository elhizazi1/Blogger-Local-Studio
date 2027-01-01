# Changelog

## 1.0.0 — First public release

- Clean, independent distribution with six original sample themes and ten bilingual demo articles.
- Responsive turquoise Studio shell, accessible controls, Arabic and English interfaces.
- Unified original SVG icon family across both authoring editors, developer tools, plug-in controls, visual layout and the preview administration bar; balanced seven-column mobile formatting toolbar.
- Aligned authoring list controls, evenly distributed label suggestions without orphan rows, and paired color-picker and transparency controls at equal heights.
- Resolve explicitly selected project roots to canonical filesystem paths on Windows and macOS while continuing to reject linked managed children. Cross-platform CLI installation and private-home regression coverage.
- Retry transient Windows file locks during atomic saves without deleting the destination, serialize file-watcher reads with project writes, and drain queued work on shutdown.
- Interactive template-derived visual layout, including Blogger b:tag wrappers and safe layout CSS, with visibility/edit/add controls, full-viewport auto-fit with enlarged mobile widget cards, compact controls and pinch zoom/touch pan, type-specific widget dialogs, illustrated local widget catalog and expandable widget outline.
- Direct XML editor with font scaling, word wrap, accurate line numbers and line navigation.
- Template compatibility analysis, local feed and resource inspectors, audit estimates, backups and project workspaces.
- Advanced blog and post settings round-trip through the dashboard; draft status and metadata are retained on editing.
- Public listings exclude unpublished content; explicit local permalink previews remain available. Duplicate workspace IDs cannot overwrite saved projects.
- Offline-first startup, isolated preview sandbox, protected administrative endpoints and bounded public imports.
- Confirmed reset to white default, independent cleaning XML download and temporary blank preview with theme backup and unchanged content.
- Local project deletion now requires confirmation; deleting the active saved project detaches it without removing the working files.
- Local Plugin SDK v1: bounded ZIP/folder import, enable/disable/remove, digest-bound permissions and sandboxed browser UI, with example and documentation.

- Added a persistent local Plugin Library for validated original ZIP archives, bulk folder/file import, independent installation/removal, and portable ZIP backup export.

- Plugin imports and archive changes update both panels immediately with localized in-card progress and error feedback; direct disk changes are detected automatically.

- Preconfigured public Google OAuth client for one-click Blogger account connection; custom credentials remain optional. Browser sign-in returns directly to the Blogger tools filter.

- Global rootless-installable `bls` CLI with isolated external project folders, active XML auto-discovery, private account storage and real file synchronization.
- Project-folder XML, plugin ZIP/folder and Studio content JSON imports, non-overwriting file exports with portable image manifests, local content backups/restore and confirmation before live Blogger modifications.

- Searchable compact Blogger account cards with lazy, bounded statistics, a single selected blog panel, confirmed selected-only imports and paginated content tabs.

- Enhanced hosted Blogger editor with HTML formatting, label suggestions, publication dates, reader comments, locations, post scheduling and page drafts. Metadata-preserving patch updates, bounded requests and explicit API limitations for SEO fields.
- Contextual skeleton loading, retry without losing loaded items, unsaved edit safeguards and accessible floating notifications with progress, success and error states.

- Refined mobile Blogger content cards with clear spacing, compact SVG actions and readable numeric dates; aligned icon toolbar, in-tag cursor placement, compact creation controls and separate labeled date/time inputs to avoid malformed RTL datetime placeholders.

- Separate local plugins from built-in tools, functional shortcuts for all five built-ins, semantic allowlisted icons in manifests and archives, direct installation of the improved Theme Stats 1.1.0 example, clearer permissions and launch/close feedback.

- Release-quality corrections: reversible Arabic/English language switching with authored-content isolation; welcome preference persistence; keyboard-only mobile focus.
- Preserve unsaved XML, local settings and article drafts through navigation, pagination and safe refresh; guarded editor writes and clear public-import warnings.
- Complete authenticated Blogger pagination within explicit bounds; failed imports leave local content intact. Private home OAuth storage, session-race protection, loopback account access, and plugin frame navigation defenses.
- Preserve workspace changes and immutable cached image versions; reject escaping modular includes; atomic exports; support generic Blogger resizeImage infix expressions and known full jQuery CDN core URLs.

- Distinguish local XML from remote blog content, add a guided original theme backup shortcut to the selected blog’s Theme page (Blogger browser session), and reuse the confirmed local compatibility/import workflow. Re-importing Blogger content preserves the locally installed XML.
- Add literal tag/text search to the live XML editor, exact match selection, previous/next navigation, and a result count without changing the XML or go-to-line controls. Remove the obsolete direct backup URL that returns HTTP 404.

Known limitations: the local engine cannot reproduce all proprietary Blogger-hosted features. Google OAuth integration requires an online connection and access permitted by the app’s Google OAuth audience settings.

- Add bounded appearance undo/redo history, including steps across explicit saves within the active session. Preserve revision checks and reset history when reloading or switching templates. Keep floating notifications above visible sticky action buttons.
- Replace the native appearance color picker with a local hue wheel, exact CSS color input, opacity and explicit Apply/Cancel.
- Load language pack management only when its Settings panel is opened; show localized, contextual API compatibility errors without account identifiers or query details.
- Add data-only community language packs with complete translation template, strict key/placeholder validation, immediate RTL/LTR switching, export, and removal.
- Use the same offline brand favicon and touch icon in the Studio, welcome page, and public website without changing preview theme icons.
- Add local, dependency-free syntax highlighting for XML and explicit CSS/JavaScript regions, with a toggle, native text editing, a buffered viewport color window for large templates, and a clearly indicated plain-text fallback for exceptionally large or incompatible layouts.

- Build the appearance editor from authored variable groups and metadata; preview unsaved values in an isolated iframe, support group resets, ranged values, font/background controls and independent additional CSS for compatible skins. Legacy theme-specific structural layout presets are not inferred.

- Preserve authored appearance sections for older API responses, organize ungrouped skins by variable type, align section and history controls, and use a preview-free appearance editor on phones. Section restoration is scoped to the selected section and undoable as one action.

- Render the active blog title in Header gadgets and keep hosted translation loading/failure states inside the template panel while preserving native late success and preview isolation.
- Chain vertical scrolling from the normal visual layout to the dashboard at both boundaries; keep fullscreen gestures isolated. Avoid rebuilding the hidden widget list, moving unchanged cards or repeatedly measuring gutters during zoom. Keep interior scroll native and hand off the remaining movement of a continuous near-boundary touch swipe; reuse a loaded canvas when revisiting the same layout.

- Add a mobile-friendly visual placement dialog with exact section and insertion position, available from movable handles and the widget editor. Optional local restriction override works in both layout views, while the exported constraint attributes and backup behavior remain intact. Recover genuinely loaded late Google language choices; distinguish examples and unavailable translation from actual translated content.
- Align mixed-language widget titles to the interface side without changing their reading direction; place the move action next to the eye and pencil with identical sizing. Add confirmed local deletion for unlocked widgets, with the existing layout backup and restore mechanism.
- Keep a new, stationary mobile tap responsive immediately after layout pan or pinch. The visual canvas activates a verified touch directly, suppresses only synthetic duplicates, and allows the title area of a movable card to serve as a larger touch target without changing its design.
- Visual layout grip supports direct touch and mouse dragging, with a live insertion indication, local constraint validation and no automatic XML save. A short tap still opens precise section/position selection.

- Reduce large-blog runtime overhead with shared date formatters and single-pass label indexing; preserve rendered reference output, article text after stripped void tags, legacy macro conditions and terminal JavaScript/JSON escaping.
- Defer inactive post selectors and closed context highlighting until requested. Coalesce preview and toast geometry work outside ResizeObserver callbacks.
- Move XML lexical indexing off the main thread, render only the visible syntax window, cache wrapped line measurements and skip unchanged tool refreshes by revision. Native plain-text editing remains available when a highlight cannot be aligned.
- Isolate layout, theme, template, history and content recovery files per saved workspace. Preserve ambiguous legacy backups on disk instead of applying them to a different project. Require confirmation and revision checks for appearance restoration and prevent conflicting editor changes.
- Accept numeric imported post IDs for local editing while refusing ambiguous IDs. Cache plugin archive descriptors with fresh digest checks for every archive action; prevent a removed language pack from being reactivated by a delayed response and honor validated custom locale direction in plugin frames.
- Preserve the template's styled translation buttons when genuine Google language options arrive late; configured but unavailable options remain disabled. Hosted service availability and browser isolation still determine whether translation can complete.
- Offer an explicit Online-only translation compatibility preview in its own temporary loopback origin. Normal Studio and embedded preview isolation remain unchanged; only eligible content is served, private or unverified authenticated imports require the demo-content alternative, and the read-only listener expires or stops on request or workspace changes.

- Consolidate Blogger gadget additions, duplication and deletion inside Layout (visual and list), with the Developer Tools card opening the existing layout editor. Respect authored constraints unless explicit local override is enabled; keep backups and revision checks.
- Clarify the distinction between installable Studio plugins and built-in tool shortcuts. Both XML download entry points now share the same lightweight export route and filename; project-folder exports remain independent.
- Put appearance recovery inside Customize. Bind the saved XML backup to its exact post-save revision and workspace; use the history panel if subsequent edits make the quick restore stale. Older full-template backups require explicit consent.
- Provide a unified local Posts & Pages workspace with filtered and paginated lists, focused Compose/HTML editors, formatting controls, local draft and publish/revert actions, publication date and optional time, permalink and SEO fields. Unsaved content preview renders the current template into a network-disabled, non-executing snapshot. Advanced HTML remains editable in source mode without silent normalization. Hosted Blogger operations remain separate.
