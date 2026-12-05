# Changelog

## [0.1.0] - 2026-12-05

### Added

- Skeleton of the Baton bundle: host half (`index.js`, `lib/*`), client dock (`client.js`), bundle patch and locale files.
- The model-output JSON contract (`lib/contract.js`): 3 candidates, `verify`/`next`/`fix` kinds, 60-character cap, placeholder and duplicate rejection.
- Local learning store (`lib/learning.js`) capped at 50 accepted candidates.
- Unit tests for the contract and the learning store.
- Live end-to-end script (`test/e2e-live.mjs`): boots the `baton-test` profile, drives a real turn in Chrome, asserts the dock contract, and quarantines the session it creates.
- `icon.svg` (128×128) and a desensitized README screenshot (`docs/dock-zh.png`).
