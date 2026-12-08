# VERIFY

Release record for `@vfvrpq/dsh-baton`.

## 0.1.0 — 2026-12-08

- npm: `@vfvrpq/dsh-baton@0.1.0` (latest), https://www.npmjs.com/package/@vfvrpq/dsh-baton
- shasum: `0a7dac580f3e5b7fb4b50705eb015e46d4bd5027`
- git tag: `v0.1.0` (annotated, `c046bd0`), pushed to origin
- repo: https://github.com/439436269-ctrl/dsh-baton
- market PR: https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/21695 (open; CI pending at release time)
- `engines.dsh`: `>=0.2.2-rc.1 <0.2.3-0`. The 0.2.3 admission adapter exists, but the plugin has not been run on 0.2.3 yet, so the range is not widened.
- `peerDependencies`: empty on purpose — the plugin imports no host core package; `@deepseek-ai/schemastery` stays a regular dependency per DSH convention.
- package contents: 21 files, 72.6 kB packed / 139.3 kB unpacked (`npm pack --dry-run` local, same file list as the published tarball)
- install check: `npm install @vfvrpq/dsh-baton@0.1.0` in a clean temp project succeeded; installed version reported `0.1.0`.
- tests: 17 unit tests pass (`node --test test/*.test.mjs`); live e2e passes on DSH 0.2.2-rc.5 — three candidates, localized kinds, disjoint reroll, `2`/`Tab`/`Esc`, and the settings toggle written through configForms and surviving a reload.
