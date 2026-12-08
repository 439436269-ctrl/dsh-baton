# Changelog

## [0.1.5] - 2026-12-08

### Changed

- The footer now reads `@vfvrpq/dsh-baton@<version> · 下一步候选` (English: `next-step candidates`), so the panel identifies the package and says what it is.

## [0.1.4] - 2026-12-08

### Changed

- The `Tab` keycap now sits next to `1` on the first row, so the first candidate reads `Tab 1`.
- The footer shows `Baton · 学习仅存本机` / `Baton · learning stays on this device` instead of a lone `Tab` label.

## [0.1.3] - 2026-12-08

### Changed

- Put the package and version on the same line as the row title: `下一步候选  @vfvrpq/dsh-baton · v0.1.3`.

## [0.1.2] - 2026-12-08

### Changed

- The General settings row now shows the npm package and the running version (`@vfvrpq/dsh-baton · v0.1.2`), so the row is identifiable.

## [0.1.1] - 2026-12-08

### Documentation

- Add screenshots for the three-candidate panel, `Tab` accept, reroll, and the Settings toggle. Every image is clipped to the main area, with no workspace or session titles.
- Code is unchanged from 0.1.0.

## [0.1.0] - 2026-12-05

### Added

- Skeleton of the Baton bundle: host half (`index.js`, `lib/*`), client dock (`client.js`), bundle patch and locale files.
- The model-output JSON contract (`lib/contract.js`): 3 candidates, `verify`/`next`/`fix` kinds, 60-character cap, placeholder and duplicate rejection.
- Local learning store (`lib/learning.js`) capped at 50 accepted candidates.
- Unit tests for the contract and the learning store.
- Live end-to-end script (`test/e2e-live.mjs`): boots the `baton-test` profile, drives a real turn in Chrome, asserts the dock contract, and quarantines the session it creates.
- `icon.svg` (128×128) and a desensitized README screenshot (`docs/dock-zh.png`).
- Chinese README (`README.zh.md`) with a language switch; English stays the default `README.md`.
- Settings-page e2e: toggles the master switch, asserts it is written to the profile patch, survives a reload, and restores.
- Admission compatibility layer (`lib/http.js`): probes `connection.authentication`, its property form, then `connection.admit`, so the 0.2.3 move is handled without dropping 0.2.2.
