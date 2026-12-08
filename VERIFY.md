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

## 0.1.1 — 2026-12-08

- Docs-only release; code is identical to 0.1.0.
- shasum: `e891a22a2679f29b5298e2e884d852e0a279f084`; 24 files / 249.6 kB packed.
- Screenshots added: `docs/candidates.png`, `docs/accepted.png`, `docs/rerolled.png`, `docs/settings.png`; `docs/dock-zh.png` removed (superseded by `candidates.png`).
- Both READMEs render the gallery. Every image is clipped to the main conversation area; no workspace names, session titles, account data or local paths appear.
- Registry note: `dist-tags.latest` turned to 0.1.1 immediately, but an `npm install` in a project with a warm corgi cache may briefly fail with `notarget`; a fresh cache installs 0.1.1 and lists the four screenshots.

## 0.1.2 — 2026-12-08

- The General settings row now shows the npm package and running version (`@vfvrpq/dsh-baton · v0.1.2`) above the description, so the row is identifiable.
- shasum: `5a70ab25c215ae350df1acf661e45a3368e3a7b2`; 24 files.
- `docs/settings.png` refreshed; `npm install @vfvrpq/dsh-baton@0.1.2` verified in a clean project with a fresh cache.
- Tests: 17 unit tests pass; live e2e passes (candidates, reroll, keys, settings toggle persistence) after the settings-row change.

## 0.1.3 — 2026-12-08

- The package and version now sit on the same line as the row title: `下一步候选  @vfvrpq/dsh-baton · v0.1.3`.
- shasum: `3813c0bee560ac3f07d07c0e270d56323c352820`; 24 files.
- `docs/settings.png` refreshed. Verified in a live host at 800×800 (settings dialog, General tab).
- Unit tests pass. The live e2e is currently blocked by a local harness quirk: the temp profile reopens its previous conversation and "New session" does not change the conversation id, so the pre-send guard refuses to run. No session was written to; this is test infrastructure, not the plugin.

## 0.1.4 — 2026-12-08

- The `Tab` keycap now sits immediately left of `1` on the first row, so the first candidate reads `Tab 1`.
- The footer's left side now shows `Baton · 学习仅存本机` / `Baton · learning stays on this device` instead of the old `Tab` label.
- shasum: `2267a17f13e963b1152e6308ef72330042b91baa`; 24 files.
- `docs/candidates.png` refreshed from a live host (1168×800, main area only).

## 0.1.5 — 2026-12-08

- The footer now reads `@vfvrpq/dsh-baton@<version> · 下一步候选` (`next-step candidates` in English) instead of the vague brand line.
- The running version is fetched from the Host `prefs` endpoint once per dock mount, so the label follows the installed package rather than a hardcoded string.
- shasum: `a17d615549b8b2a9c45d01e84f994d095c4cf444`; 24 files; `docs/candidates.png` refreshed.
- Desktop install note: npmmirror had not mirrored 0.1.5 yet, so the profile install needed `registry=https://registry.npmjs.org/`.
