# Release checklist

Use a clean checkout or source archive. Do not copy working directories, tokens, test archives or third-party themes into a public release.

## Automated verification

- Run the syntax check, test suite, gallery verification and template matrix.
- Exercise the actual packaged CLI, not just the source checkout, in an independent project directory.
- Keep the reproducible compatibility results with the release. Where a third-party template contains invalid script, reports a missing hosted service or differs from Blogger, disclose the limitation rather than modifying the original template or claiming full compatibility.
- Check Arabic and English in both directions, light and dark appearance, small mobile and desktop widths, keyboard navigation, and persistence of local edits.
- Confirm export and re-import, plugin activation and removal, project backups, template digest preservation, and upgrade without replacing local project content.

## Physical-device and hosted service checks

Browser emulation is not certification for Android or Termux. Test a fresh install on a supported physical Android device, including a small WebView viewport and a normal system browser. Test the globally installed CLI in the application's own accessible home directory.

Use an independent disposable Blogger test blog for real Google sign-in, account switching, content import, saving a draft, editing labels, scheduling, and explicitly publishing or reverting a test item. Never perform first-time validation against a production blog. The API does not expose the original remote theme XML, search-description or custom-permalink editing fields. Use the official Blogger interface for those operations.

Google OAuth Testing mode allows only listed test accounts. Before offering sign-in to the general public, check the app's audience, authorized client and applicable verification requirements in the Google Cloud console. Public access is not established merely by the local test suite passing. The public OAuth client identifier is not a secret; user tokens and private custom credentials must not be distributed.

## Release artifacts

Distribute the clean source ZIP and the npm tarball through the intended release channel. A local tarball can be installed with npm without publishing the package to the public registry. The source package remains private to prevent accidental npmjs publication. The release workflow prepares a separate, scoped `@elhizazi1/blogger-local-studio` tarball with GitHub’s npm registry as its only publish target, after rechecking the published stable release and tests. Review package visibility in GitHub Packages after initial publication. The direct release tarball is available without registry authentication.

Include the license and third-party notices. Preserve the original Studio sample templates and SDK example. Do not inadvertently ship the user's active theme, imported content, plugin-library files, locally installed language packs, tokens, backups, or private configuration.
