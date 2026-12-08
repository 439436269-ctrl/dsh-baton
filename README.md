# Baton

English · [中文](README.zh.md)

**Three next-step candidates above the composer.** After an assistant turn, Baton shows three different moves — verify what just happened, advance to the next concrete step, or correct the direction. `Tab` takes the first, `1/2/3` picks one, and Baton remembers what you accepted.

![Baton: three candidates above the composer](docs/candidates.png)

*Chinese UI; candidates follow the conversation language.*

## Screenshots

![Three candidates above the composer](docs/candidates.png)

*After a turn: three different moves — verify, next, fix.*

![Tab fills the composer](docs/accepted.png)

*`Tab` (or `1/2/3`) puts the candidate into the draft; nothing is sent.*

![Another batch](docs/rerolled.png)

*`↻` asks for a different batch; none of the shown candidates repeat.*

![Settings toggle](docs/settings.png)

*The master switch lives in Settings → General.*

> Status: preview build (host half + client dock + JSON contract + live e2e). Not on npm yet.

## Why three

A single ghost line guesses *the* next message. A batch of three covers the three things a developer actually does after a reply:

| kind | meaning | example |
|---|---|---|
| `verify` | check the finished work | 跑一下 pnpm test，过了就提交 |
| `next` | advance one concrete step | 先把失败的两条修了 |
| `fix` | flag a risk or correct course | 这个改法会动到公共 API，先别合 |

Every candidate must carry a concrete fact from the turn (file, command, test, error). Content-free lines like “继续” are rejected.

## Install

```
dsh plugin --profile desktop add @vfvrpq/dsh-baton
```

Requires DSH `0.2.2-rc.1` – `0.2.2.x`. The client half loads on the next page refresh.

## Interaction

- Appears only when the assistant finished, the composer is empty and the session is idle.
- `Tab` → first candidate; `1` `2` `3` → that candidate; `Esc` → dismiss the batch; `↻` → another batch.
- Typing hides the panel and aborts the in-flight request.
- Nothing is ever sent automatically, and the request never enters the transcript, the context window or the token meter (the provider still bills it).

## Configuration

Settings → Plugins → Baton, or the `baton` row in `cordis.patch.yml`:

| key | default | meaning |
|---|---|---|
| `enabled` | `true` | master switch |
| `provider` / `model` | `""` | pin the route; both must be set. Empty follows the session. A cheap or local model keeps this nearly free |
| `learn` | `true` | remember accepted candidates (local only) and use the last two as style examples |

## The JSON contract

The model is asked for exactly one JSON object:

```json
{"items":[
  {"text":"跑一下 pnpm test，过了就提交","kind":"verify"},
  {"text":"先把失败的两条修了","kind":"next"},
  {"text":"这个改法会动到公共 API，先别合","kind":"fix"}
]}
```

Rules enforced in `lib/contract.js` (the single source of truth for both halves):

- at most 3 items, each 2–60 characters, one line;
- `kind` must be `verify` / `next` / `fix`, otherwise it falls back to `next`;
- placeholders (“继续”, “好的”, “next”, “continue”, …) are dropped;
- duplicates after punctuation-insensitive comparison are dropped;
- unparseable output yields `[]` — the Host shows nothing rather than an error.

The Host → client wire is `{ enabled: boolean, items: [{ text, kind }] }`; `validateWire` guards the client so a stale or malformed response never renders a chip.

## How it works

1. The Host reads the session's derived messages, keeps the last 4 human/assistant turns (≤ 4000 chars), the task anchor and the last tool calls (name/target/status only), and drops Harness-injected context.
2. It loads `prompt.zh.txt` / `prompt.en.txt` as the system prompt and sends the JSON payload as one user message.
3. One model call per batch (`purpose: "baton"`), 320 output tokens, 8 s timeout, lowest reasoning effort the model supports.
4. The client renders the batch in the `conversation.input.dock` slot and posts accept/dismiss feedback for local learning.

## Privacy

Only the current session's recent turns — the same content the model already sees — are sent to the configured provider. Learning records stay in `$DSH_HOME/baton/learning.json` on this machine; nothing is uploaded.

## Development

```bash
node --test test/*.test.mjs   # unit: contract + learning
node test/e2e-live.mjs        # live: temp profile + Chrome; quarantines its session
```

The live script boots the `baton-test` profile with the app-bundled `dsh` CLI, drives one real turn in headless Chrome, asserts the dock contract (three candidates, localized kinds, a disjoint reroll, `2`/`Tab`/`Esc`), checks that the settings toggle is written to the profile patch and survives a reload, and moves the session it created into `$DSH_HOME/_quarantine-sessions` afterwards. It needs a working model route; set `BATON_PROFILE`, `DSH_CLI` or `DSH_HOME` to override the defaults.

Layout: `index.js` (wiring) · `lib/contract.js` (JSON contract) · `lib/prompt.js` · `lib/generate.js` · `lib/predict.js` · `lib/http.js` · `lib/learning.js` · `client.js`.

## Compatibility

- 0.2.2 line: `connection.admit`.
- 0.2.3 line: `admit` moved onto the `connection.authentication` sub-service; `lib/http.js` probes `connection.authentication`, its property form, then `connection.admit`, and falls through when one throws.
- `engines.dsh` stays on `0.2.2.x` until the plugin has actually been run on 0.2.3.

## License

MIT
