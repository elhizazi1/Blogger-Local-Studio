# Blogger Local Studio Plugin SDK v1

A plugin is an offline, local UI module, not a Blogger widget or a remotely hosted app. The five built-in Studio modules remain separate. The first SDK version supports local inspection and utility extensions; it intentionally provides no account, network, filesystem or write APIs.

## Create a plugin

Create a folder with `plugin.json` and one self-contained JavaScript ES module (bundle dependencies before packaging; relative module imports are not supported). Example:

```json
{
  "id": "my-theme-stats",
  "name": "Theme Stats",
  "version": "1.0.0",
  "apiVersion": 1,
  "description": "Inspect the active XML template locally.",
  "icon": "chart",
  "ui": "ui.js",
  "permissions": ["theme.read"]
}
```

IDs contain lowercase letters, digits, underscores and hyphens (maximum 48 characters) and must not collide with built-in or installed IDs. Use a semantic version, a short name, and an SDK version of 1. The `ui` path is relative to the package root. UI source must have a named `mount(root, sdk)` export:

```js
export async function mount(root, sdk) {
  const { xml } = await sdk.theme.read();
  const output = document.createElement('p');
  output.textContent = new TextEncoder().encode(xml).length + ' XML bytes';
  root.append(output);
}
```

Use standard browser DOM APIs inside the supplied root; render text with `textContent` rather than injecting untrusted HTML. The iframe has light/dark design tokens and uses the selected installed language code and text direction when launched. Plugin authors are responsible for their own content translations. The SDK version is `sdk.version`. Calls return snapshots for the current launch, not live subscriptions.

### Choose a Studio icon

The optional `icon` key selects one of Studio's own semantic icons. It is used in registered-plugin cards, archive cards and the running extension header. Choose the closest match:

| Utility | Icon keys |
|---|---|
| General extension and tools | `plug`, `tools` |
| Theme statistics and analysis | `chart`, `gauge`, `shield`, `search` |
| Code and template inspection | `code`, `file`, `layout`, `resource` |
| Content and feeds | `feed`, `text`, `image` |
| Appearance and account-related identity | `palette`, `cloud` |

Use the exact lowercase string. Omitting the key selects `plug` (including older packages). Unknown icons, URL strings, image paths, markup and non-string values are rejected during package validation. Studio never loads arbitrary plugin-supplied icons, and an icon does not grant any additional permission or capability.

### What SDK v1 can actually do

| Permission | SDK call | Result |
|---|---|---|
| None | No data access | Standalone DOM utility |
| `theme.read` | `await sdk.theme.read()` | `{xml}` of the active local template |
| `blog.summary` | `await sdk.blog.summary()` | Blog title, language and counts of local posts, pages and comments |

- **Template inspection** (`theme.read`): count Blogger sections/widgets, measure the XML size, analyze markup and display suggestions or a report. The XML snapshot is only available after explicit approval. A proposed change can be shown as text, but the plugin cannot apply it to the active template.
- **Blog dashboard** (`blog.summary`): build aggregate counters or a chart with the local title, language, and number of local posts, pages and comments. It does not receive full article/page/comment text.
- **Standalone utilities** (empty `permissions: []`): a CSS color converter, HTML snippet formatter, text converter, or calculator using user-supplied input and browser DOM APIs, without access to Studio data.

For example, a plugin requesting `blog.summary` could render a local count with:

```js
export async function mount(root, sdk) {
  const { title, posts, pages, comments } = await sdk.blog.summary();
  const heading = document.createElement('h3');
  heading.textContent = title;
  const counts = document.createElement('p');
  counts.textContent = `${posts} posts · ${pages} pages · ${comments} comments`;
  root.append(heading, counts);
}
```

Undeclared/unapproved calls reject. No OAuth token, credentials, post/page bodies, write, network or publishing APIs are exposed. Plugins are installed disabled. Enabling requires reviewing the permission list and the current source digest; changing the manifest or code revokes approval. The sandbox has an opaque origin and restrictive CSP, which prevents direct access to the parent DOM and blocks normal remote fetches and subresources. It is not a guarantee against hostile code, browser navigation behavior, browser vulnerabilities or excessive client CPU use. Install only trusted packages; the active XML can itself contain sensitive information.

## Install and manage

In Developer Tools → Plugins, use **Import ZIP** or **Import folder** in the installed-plugins panel. On mobile browsers without a folder picker, use ZIP. The newly imported package is disabled until you review its permissions and explicitly Enable it. Select Launch to open its sandboxed interface. Close or disable the running frame to stop the extension; reopen it for a fresh snapshot. Delete removes the local plugin directory; built-ins cannot be removed. ZIP must use ordinary stored/deflate compression and contain the manifest at the root or within a single containing folder. Max ZIP size 2 MiB, expanded package size 3 MiB, 32 files, UI module 1 MiB. ZIP traversal, symlinks, duplicate paths/IDs, unsupported SDK versions, invalid icon keys and unknown permissions are rejected. No package manager or dependency download is performed.

[Theme Stats 1.1.0 example source](../examples/plugins/theme-stats/) and [ZIP](../examples/plugins/studio-theme-stats.zip) are included. Developer Tools → Local plugins offers the **Install example** action directly, without needing to download and re-import the same ZIP. Built-in tools have direct Open tool shortcuts and require no activation. It requests `theme.read` only, shows XML byte size and defined sections/widgets, and provides Arabic/English and dark/light presentation. Existing installed copies of 1.0.0 are not silently replaced. To upgrade an installed copy, retain the old ZIP if desired, remove the installed copy, then install 1.1.0 and review its permissions again. Legacy manually copied `plugins/<id>/plugin.json` + UI modules can be discovered, but are disabled until approved and launched in the sandbox.

## Arabic

الإضافات المحلية منفصلة عن أدوات Blogger. استورد ZIP أو مجلد الإضافة ثم راجع الصلاحيات وفعّلها وشغّلها داخل إطار معزول. تدعم النسخة الأولى قراءة XML للقالب أو ملخص المدونة بعد الموافقة فقط. لا يوجد وصول إلى رموز الدخول أو تعديل المدونة أو النشر. المثال المرفق يوضح بناء إضافة جاهزة دون أي اعتماد خارجي.

يمكن إضافة أدوات تحليل XML وإحصائيات المدونة المحلية، أو أدوات مستقلة مثل محوّل الألوان والنصوص دون طلب صلاحيات. لا يدعم SDK الإصدار الأول كتابة الملفات أو النشر أو الشبكة أو بيانات OAuth أو مراقبة التغييرات الحية. يعرض كل تشغيل لقطة ثابتة؛ أعد فتح الإضافة لتحديثها. حقل `icon` اختياري لاختيار أيقونة من قائمة Studio المعتمدة، مثل `chart` و`code`، بينما تُرفض الروابط والأيقونات الخارجية. مكتبة الإضافات تحفظ ملفات ZIP فقط، ولا تثبّت الإضافة أو تفعّلها تلقائياً.

## Local Plugin Library

The Developer Tools → Plugin Library card stores validated plugin ZIPs separately from installed plugins. This is a local archive, not a marketplace.

- Add ZIP files (multiple files) or select a folder containing ZIPs. Packages are validated and saved without installation, execution, or permission grants.
- The `plugin-library/` directory is created in the Studio project on first use. Valid ZIPs can also be copied directly into this directory; refresh the library to discover them. Use simple ZIP filenames (letters, digits, spaces, dashes, underscores and parentheses).
- ZIP imports through the installed-plugins manager also retain the original ZIP bytes automatically. The existing unpacked-folder installation route remains available independently.
- Different versions may coexist in the library. Identical imported archives are deduplicated by SHA-256. An already installed plugin must be removed before installing another version; no silent replacement or upgrade occurs.
- Install from the library, review the requested permissions, then explicitly enable and launch the plugin. Removing an installed plugin leaves archived ZIPs intact; deleting an archive leaves installed code and approval state intact.
- Export Library downloads a ZIP containing the valid original plugin ZIPs. Extract it and select the resulting folder using Import ZIP folder. Invalid or excess files are reported and omitted from the export. It does not include approvals, OAuth credentials, active templates, or blog content.
- Limits: 64 ZIP archives, 2 MiB per archive, existing SDK package limits and validation apply. Manually copied invalid archives must be removed or corrected on disk. The folder is excluded from project source control.

Both panels synchronize immediately after imports, installations, removals and permission changes without reloading the page. File selection and upload status appear inside the relevant panel. Studio also checks archive directory metadata while Developer Tools is visible and refreshes when returning from another app or when files are copied directly into the directory.
