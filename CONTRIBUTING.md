# Contributing to Blogger Local Studio

Blogger Local Studio welcomes improvements to its local Blogger runtime, template compatibility, localization, accessibility, CLI, and plugin SDK.

## Getting started

Use Node.js 20.11 or later. Clone the repository and run `npm start`. The server listens locally; use the bundled demo themes and fictional content to reproduce a problem.

Before proposing a change:

```sh
npm run check
npm test
npm run verify:gallery
npm run verify:templates
```

For UI changes, check a phone-sized and desktop-sized viewport in light/dark and Arabic/English modes. For renderer changes, supply a minimal, redistributable XML fixture; preserve the original file and explain any limitations. Do not include proprietary themes, private blog data, credentials, OAuth tokens or personal paths.

## Template compatibility and localization

Use the [template compatibility report](https://github.com/elhizazi1/Blogger-Local-Studio/issues/new?template=compatibility.yml) to share tested theme names, versions, devices and results, including failures. Link to publicly licensed source or provide a small original reproduction. See the [compatibility guide](docs/COMPATIBILITY.md) for the verification procedure.

For a new interface language, download the full language template from Studio, translate every key, and validate the pack against the [language pack guide](docs/LANGUAGE-PACKS.md).

## Pull requests

Keep changes focused and include regression tests where possible. Explain the behavior, the reproduction steps, and the actual verification performed. Do not assume a local rendering result guarantees compatibility with hosted Blogger. Test remote operations only on a disposable blog with permission.

Plugins should follow the [Plugin SDK](docs/PLUGIN-SDK.md), request the minimum capabilities, and declare their purpose and license.

By contributing, you agree that your contributions can be distributed under the [MIT license](LICENSE).

Please follow the [community code of conduct](CODE_OF_CONDUCT.md).
