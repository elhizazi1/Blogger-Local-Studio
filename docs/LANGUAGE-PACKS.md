# Studio interface language packs

Blogger Local Studio includes Arabic (RTL) and English (LTR). You can create, validate and install additional interface languages locally without editing the application or publishing a plugin.

## Create and install a pack

1. Run Studio and open **Settings → Language packs**.
2. Select **Download translation template**. The JSON file includes all current translation keys, empty translation values, and English reference strings.
3. Edit the downloaded JSON. Set `meta.code` to a unique lowercase language code (for example `fr` or `pt-br`), `meta.name` to the language's English name, `meta.nativeName` to its native name, and `meta.dir` to `ltr` or `rtl`. Keep the `format` field unchanged.
4. Translate every value in `strings`. Keep keys and numbered placeholders such as `{0}` and `{1}` intact. Identical source phrases must have consistent translations. The optional `reference` object is for reference only; it is not used as the authoritative validation catalogue.
5. Select **Import language pack**, choose the JSON file, and review the validation results. The report lists missing, invalid, unknown and English-identical keys. English-identical values may be legitimate (product names and technical terms), so these are reported but not rejected.
6. Once the report shows 100% complete and no invalid metadata or keys, choose **Install and use language** and confirm. Both language selectors refresh and the interface changes immediately; no server restart or page reload is necessary.

Validation checks structure, completeness and placeholders. It **cannot** establish linguistic quality or that every text is genuinely translated. Review language packs before installing or distributing them.

## Manage and update packs

The **Installed language packs** list supports downloading an installed pack as shareable JSON and removal with confirmation. Removing the active pack returns the interface to English. Bundled Arabic and English and existing manually supplied locale files cannot be removed or overwritten through this feature. To update an installed pack, remove it and install the new version. An installed pack that no longer covers all keys after a Studio update is shown as needing an update, but is excluded from the selector so it cannot silently create a partly translated interface. Download the new template to update its keys.

In the CLI, packs are stored next to (not inside) the private account settings in `~/.bls-studio/locales/`, shared by projects. If private user storage is unavailable, Studio uses `.bls-locales/` inside the current project's managed state. Account tokens are never read or modified by language-pack operations. Packs are plain JSON data; no scripts or executable ZIPs are installed. The management API is restricted to local loopback access.

## Scope

Packs translate the Studio interface and its shared preview admin-bar strings. The sandboxed preview may isolate storage from the Studio tab; it does not share the active language automatically across tabs. The separate CLI welcome page remains Arabic/English, and the public project website is independent. Authored blog posts, pages, templates, custom plugin names, code, URLs and raw third-party diagnostic details are not automatically translated. The existing preview-language control remains independent of the Studio interface.

Legacy developer-installed `locales/<code>.json` files remain supported; their completeness is not enforced by the managed pack importer.
