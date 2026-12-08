#!/usr/bin/env node
/**
 * Live end-to-end test for Baton.
 *
 * Boots the `baton-test` profile with the app-bundled dsh CLI, drives a real
 * turn in Chrome, and asserts the dock contract:
 *
 *   - the client bundle is loaded and the panel renders three candidates;
 *   - kinds are localized;
 *   - a reroll returns a disjoint batch;
 *   - `2` / `Tab` fill the composer, `Esc` dismisses;
 *   - accept posts feedback and no console error appears.
 *
 * The run creates one real session; every session directory created during the
 * run is moved to `$DSH_HOME/_quarantine-sessions` afterwards, so the sidebar
 * stays clean. Requires a model route that answers (the temp profile uses the
 * shared DeepSeek account).
 *
 * Usage:
 *   node test/e2e-live.mjs [--keep-session]
 *
 * Env:
 *   DSH_CLI        app-bundled dsh CLI (defaults to %LOCALAPPDATA%)
 *   DSH_HOME       DSH home (defaults to ~/.dsh)
 *   BATON_PROFILE  profile name (default: baton-test)
 *   BROWSER_HOME   playwright-core install root (default: ~/.dsh-browser)
 */

import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { zstdDecompressSync } from 'node:zlib'
import assert from 'node:assert/strict'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(HERE, '..')
const LOCAL_APPDATA = process.env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local')
const DSH_CLI =
  process.env.DSH_CLI ??
  join(LOCAL_APPDATA, 'Programs', 'DeepSeek Harness', 'resources', 'runtime', 'cli', 'bin', 'dsh.cmd')
const DSH_HOME = process.env.DSH_HOME ?? join(homedir(), '.dsh')
const PROFILE = process.env.BATON_PROFILE ?? 'baton-test'
const BROWSER_HOME = process.env.BROWSER_HOME ?? join(homedir(), '.dsh-browser')
const SESSIONS = join(DSH_HOME, 'sessions')
const QUARANTINE = join(DSH_HOME, '_quarantine-sessions')
const ARTIFACTS = join(REPO, '.e2e-artifacts')
const PROMPT = '用一句话说明 DSH 的插件系统'
const PACKAGE = '@vfvrpq/dsh-baton'
// Default installs the checkout; set BATON_INSTALL_SPEC=@vfvrpq/dsh-baton to
// exercise the published tarball instead.
const INSTALL_SPEC = process.env.BATON_INSTALL_SPEC ?? REPO
const HOST_URL_TIMEOUT_MS = 60_000
const DOCK_TIMEOUT_MS = 180_000
const REROLL_TIMEOUT_MS = 120_000
// The 1440×900 page puts the sidebar (real workspace and session titles) on the
// left. Artifacts are meant to be shareable, so every screenshot is clipped to
// the main area; docs/candidates.png was produced the same way.
const MAIN_AREA_CLIP = { x: 272, y: 70, width: 1168, height: 830 }

const keepSession = process.argv.includes('--keep-session')

/**
 * @param {string} message failure reason.
 * @returns {never} never returns.
 */
function fail(message) {
  console.error(`\nFAIL: ${message}`)
  process.exitCode = 1
  throw new Error(message)
}

/**
 * @param {string} text candidate text.
 * @returns {string} punctuation-insensitive comparison key.
 */
function candidateKey(text) {
  return text
    .toLowerCase()
    .replace(/[\s。，、．.!！?？:：;；,、"'"'`“”‘’「」『』()（）[\]【】]/g, '')
}

/**
 * Copy the shipped web template when the test profile does not exist yet.
 *
 * @returns {void}
 */
function ensureProfile() {
  const profileDir = join(DSH_HOME, 'profiles', PROFILE)
  const manifestPath = join(profileDir, 'package.json')
  if (!existsSync(manifestPath)) {
    const template = join(DSH_HOME, 'profiles', 'web')
    mkdirSync(profileDir, { recursive: true })
    for (const file of ['cordis.yml', 'cordis.patch.yml']) {
      const source = join(template, file)
      if (existsSync(source)) writeFileSync(join(profileDir, file), readFileSync(source))
    }
    const manifest = {
      name: `dsh-profile-${PROFILE}`,
      private: true,
      dependencies: {},
      dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app'] } },
    }
    writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
  }

  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  const bundles = manifest?.dsh?.profile?.bundles ?? []
  // Migrate a profile created before the package moved to its npm scope.
  if (bundles.includes('dsh-baton')) {
    manifest.dsh.profile.bundles = bundles.filter((name) => name !== 'dsh-baton')
    if (manifest.dependencies !== undefined) delete manifest.dependencies['dsh-baton']
    writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
  }
  if ((manifest?.dsh?.profile?.bundles ?? []).includes(PACKAGE)) return

  const result = spawnSync(`"${DSH_CLI}" plugin --profile ${PROFILE} add "${INSTALL_SPEC}"`, {
    shell: true,
    encoding: 'utf8',
    windowsHide: true,
  })
  if (result.status !== 0) {
    fail(`could not add ${PACKAGE} to profile ${PROFILE}:\n${result.stdout}\n${result.stderr}`)
  }
}

/**
 * @returns {Set<string>} absolute session directories that exist before the run.
 */
function snapshotSessions() {
  const seen = new Set()
  if (!existsSync(SESSIONS)) return seen
  for (const workspace of readdirSync(SESSIONS, { withFileTypes: true })) {
    if (!workspace.isDirectory()) continue
    const workspaceDir = join(SESSIONS, workspace.name)
    for (const entry of readdirSync(workspaceDir, { withFileTypes: true })) {
      if (entry.isDirectory() && entry.name.startsWith('session-')) seen.add(join(workspaceDir, entry.name))
    }
  }
  return seen
}

/**
 * @param {string} sessionId session id such as `session-<uuid>`.
 * @returns {string | undefined} absolute directory of that session.
 */
function findSessionDir(sessionId) {
  if (!existsSync(SESSIONS)) return undefined
  for (const workspace of readdirSync(SESSIONS, { withFileTypes: true })) {
    if (!workspace.isDirectory()) continue
    const candidate = join(SESSIONS, workspace.name, sessionId)
    if (existsSync(candidate)) return candidate
  }
  return undefined
}

/**
 * Whether one session log already contains this run's prompt. Used as a safe
 * override when the app reuses a session directory created by an earlier probe.
 *
 * @param {string} dir session directory.
 * @returns {boolean} true when the prompt is present.
 */
function sessionHasPrompt(dir) {
  try {
    const file = readdirSync(dir).find((name) => name.endsWith('.zstd'))
    if (file === undefined) return false
    return zstdDecompressSync(readFileSync(join(dir, file))).toString('utf8').includes(PROMPT)
  } catch {
    return false
  }
}

/**
 * Whether a session already belongs to a human conversation. A fresh app open
 * can reuse an empty draft (the same id stays in the DOM); that is safe to
 * write into, but a session with user messages is not.
 *
 * @param {string} dir session directory.
 * @returns {boolean} true when at least one user message is present.
 */
function sessionHasUserMessages(dir) {
  try {
    const file = readdirSync(dir).find((name) => name.endsWith('.zstd'))
    if (file === undefined) return false
    return zstdDecompressSync(readFileSync(join(dir, file))).toString('utf8').includes('"role":"user"')
  } catch {
    return true
  }
}

/**
 * Move exactly the session this run used. A directory that predates the run is
 * left alone unless its log already contains this run's prompt.
 *
 * @param {string | null} sessionId session id read from the page.
 * @param {number} since epoch ms when the run started.
 * @returns {string[]} quarantined paths.
 */
function quarantineSession(sessionId, since) {
  if (keepSession || sessionId === null) return []
  const dir = findSessionDir(sessionId)
  if (dir === undefined) return []
  const fresh = statSync(dir).ctimeMs >= since - 5000
  if (!fresh && !sessionHasPrompt(dir)) {
    console.warn(`- not quarantining ${dir}: it predates this run`)
    return []
  }
  const targetRoot = join(QUARANTINE, `dsh-baton-e2e-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '')}`)
  mkdirSync(targetRoot, { recursive: true })
  const target = join(targetRoot, sessionId)
  renameSync(dir, target)
  return [target]
}

/**
 * @param {import('playwright-core').Page} page the app page.
 * @returns {Promise<string | null>} the open conversation's session id.
 */
async function sessionIdFromPage(page) {
  return page.evaluate(() => {
    const node = document.querySelector('[data-conversation-session]')
    const value = node?.getAttribute('data-conversation-session') ?? ''
    return value.startsWith('session-') ? value : null
  })
}

/**
 * Move every session directory created during the run out of the session tree.
 *
 * @param {Set<string>} before directories present before the run.
 * @returns {string[]} quarantined paths.
 */
function quarantineNewSessions(before) {
  if (keepSession) return []
  const moved = []
  const targetRoot = join(QUARANTINE, `dsh-baton-e2e-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '')}`)
  const now = new Set(snapshotSessions())
  for (const dir of now) {
    if (before.has(dir)) continue
    mkdirSync(targetRoot, { recursive: true })
    const target = join(targetRoot, dir.split(/[\\/]/).pop())
    renameSync(dir, target)
    moved.push(target)
  }
  return moved
}

/**
 * @returns {Promise<{ url: string, child: import('node:child_process').ChildProcess, output: () => string }>} host handle.
 */
function startHost() {
  const command = `"${DSH_CLI}" --profile ${PROFILE} --no-open --port 0`
  const child = spawn(command, {
    shell: true,
    cwd: process.cwd(),
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let output = ''
  child.stdout.on('data', (chunk) => {
    output += chunk.toString()
  })
  child.stderr.on('data', (chunk) => {
    output += chunk.toString()
  })

  return new Promise((resolvePromise, reject) => {
    const startedAt = Date.now()
    const timer = setInterval(() => {
      const match = output.match(/http:\/\/127\.0\.0\.1:\d+\/\?token=[\w-]+/)
      if (match !== null) {
        clearInterval(timer)
        resolvePromise({ url: match[0], child, output: () => output })
        return
      }
      if (Date.now() - startedAt > HOST_URL_TIMEOUT_MS) {
        clearInterval(timer)
        reject(new Error(`dsh host did not print a URL:\n${output}`))
      }
    }, 250)
    child.on('exit', (code) => {
      clearInterval(timer)
      reject(new Error(`dsh host exited before printing a URL (code ${code}):\n${output}`))
    })
  })
}

/**
 * @param {import('node:child_process').ChildProcess} child host process.
 * @returns {void}
 */
function stopHost(child) {
  if (child.pid === undefined) return
  spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
}

/**
 * Wait until the dock renders.
 *
 * @param {import('playwright-core').Page} page the app page.
 * @returns {Promise<void>} resolves when the dock appears.
 */
async function waitForDock(page) {
  const startedAt = Date.now()
  while (Date.now() - startedAt < DOCK_TIMEOUT_MS) {
    if ((await page.locator('[data-dsh-baton="ready"]').count()) > 0) return
    await page.waitForTimeout(1000)
  }
  const tail = await page.evaluate(() => document.body.innerText.slice(-600))
  fail(`the Baton dock did not appear within ${DOCK_TIMEOUT_MS} ms; page tail:\n${tail}`)
}

/**
 * @param {import('playwright-core').Page} page the app page.
 * @returns {Promise<string[]>} candidate texts in display order.
 */
async function candidateTexts(page) {
  return page.locator('[data-dsh-baton="ready"] button:has(kbd)').evaluateAll((els) => els.map((el) => el.getAttribute('title') ?? ''))
}

/**
 * @param {import('playwright-core').Page} page the app page.
 * @returns {Promise<void>} resolves when the composer is empty and idle again.
 */
async function clearComposer(page) {
  await page.locator('[data-composer-input]').click()
  await page.keyboard.press('Control+A')
  await page.keyboard.press('Backspace')
  await page.waitForTimeout(600)
}

/**
 * @param {import('playwright-core').Page} page the app page.
 * @param {string} expected expected draft.
 * @returns {Promise<void>} assertion.
 */
async function assertDraft(page, expected) {
  const draft = await page.locator('[data-composer-input]').innerText()
  assert.equal(draft.trim(), expected.trim(), `composer draft should be ${JSON.stringify(expected)}`)
}

/**
 * Open Settings → General (Chinese UI).
 *
 * @param {import('playwright-core').Page} page the app page.
 * @returns {Promise<void>} resolves when the General tab is visible.
 */
async function openGeneralSettings(page) {
  const continueButton = page.getByRole('button', { name: '继续' })
  if ((await continueButton.count()) > 0) {
    await continueButton.first().click()
    await page.waitForTimeout(300)
  }
  await page.locator('button[aria-label="账号菜单"]').click()
  await page.waitForTimeout(300)
  await page.getByText('设置', { exact: true }).first().click()
  await page.waitForTimeout(700)
  await page.getByText('通用设置', { exact: true }).first().click()
  await page.waitForTimeout(700)
}

/**
 * Locate the switch that owns the 「下一步候选」 settings row.
 *
 * @param {import('playwright-core').Page} page the app page.
 * @returns {Promise<import('playwright-core').Locator | undefined>} the switch.
 */
async function batonSwitch(page) {
  const index = await page.evaluate(() => {
    const row = Array.from(document.querySelectorAll('*')).find((element) => element.textContent?.trim() === '下一步候选')
    if (!row) return -1
    const all = Array.from(document.querySelectorAll('[role=switch]'))
    let node = row
    for (let depth = 0; depth < 8 && node; depth += 1) {
      const found = node.querySelector('[role=switch]')
      if (found) return all.indexOf(found)
      node = node.parentElement
    }
    return -1
  })
  return index < 0 ? undefined : page.locator('[role=switch]').nth(index)
}

async function main() {
  const startedAt = Date.now()
  // A remembered session would make "New session" reopen it and the run would
  // write into an older conversation. Start from a clean profile unless asked
  // to keep it.
  if (process.env.BATON_KEEP_PROFILE !== '1') {
    rmSync(join(DSH_HOME, 'profiles', PROFILE), { recursive: true, force: true })
  }
  ensureProfile()
  mkdirSync(ARTIFACTS, { recursive: true })
  const before = snapshotSessions()

  const { chromium } = createRequire(join(BROWSER_HOME, 'package.json'))('playwright-core')
  const host = await startHost()
  let browser
  let usedId = null
  const errors = []
  const feedback = []
  try {
    browser = await chromium.launch({ channel: 'chrome', headless: true })
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const page = await context.newPage()
    page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`))
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(`console: ${message.text()}`)
    })
    page.on('response', async (response) => {
      if (!response.url().includes('/baton/feedback')) return
      let body = ''
      try {
        body = await response.text()
      } catch {
        body = ''
      }
      feedback.push({ status: response.status(), body })
    })

    await page.goto(host.url, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(2500)

    const continueButton = page.getByRole('button', { name: '继续' })
    if ((await continueButton.count()) > 0) {
      await continueButton.first().click()
      await page.waitForTimeout(500)
    }
    const beforeId = await sessionIdFromPage(page)
    console.log(`session before: ${beforeId ?? '(none)'}`)

    // The real control is the icon button labelled 新建会话; the string
    // "新会话" also matches the session row and a label span.
    const newSession = page.locator('button[aria-label="新建会话"]').last()
    if ((await newSession.count()) === 0) fail('the New session button is missing')
    await newSession.click()
    await page.waitForTimeout(1200)

    // The app may reuse an empty draft, keeping the same session id. That is
    // fine — but never send into a conversation that already has user turns.
    const openedId = await sessionIdFromPage(page)
    const openedDir = openedId === null ? undefined : findSessionDir(openedId)
    if (openedDir !== undefined && sessionHasUserMessages(openedDir)) {
      fail('refusing to run: the opened conversation already has user messages')
    }

    const batonBoot = await page.evaluate((pkg) => (window.__DSH_BOOT__?.entries ?? []).filter((entry) => entry.id === pkg), PACKAGE)
    assert.equal(batonBoot.length, 1, `the ${PACKAGE} client bundle must be in __DSH_BOOT__.entries`)

    await page.locator('[data-composer-input]').click()
    await page.keyboard.type(PROMPT)
    await page.keyboard.press('Enter')

    await waitForDock(page)
    usedId = await sessionIdFromPage(page)
    assert.ok(usedId !== null, 'the open conversation does not expose a session id')
    console.log(`session used: ${usedId}`)
    const first = await candidateTexts(page)
    assert.equal(first.length, 3, `expected 3 candidates, got ${first.length}`)
    const kinds = await page.locator('[data-dsh-baton="ready"] button:has(kbd) span:first-child').allInnerTexts()
    assert.ok(
      kinds.every((kind) => ['核查', '推进', '纠偏', 'VERIFY', 'NEXT', 'FIX'].includes(kind.trim())),
      `unexpected kind labels: ${JSON.stringify(kinds)}`,
    )
    await page.screenshot({ path: join(ARTIFACTS, 'dock.png'), clip: MAIN_AREA_CLIP })

    // Reroll must produce a disjoint batch.
    await page.locator('[data-dsh-baton-reroll]').click()
    const rerolledAt = Date.now()
    let second = []
    while (Date.now() - rerolledAt < REROLL_TIMEOUT_MS) {
      second = await candidateTexts(page)
      const busy = (await page.locator('[data-dsh-baton-reroll]').getAttribute('data-dsh-baton-reroll')) === 'busy'
      if (!busy && second.length > 0 && JSON.stringify(second) !== JSON.stringify(first)) break
      await page.waitForTimeout(1000)
    }
    assert.ok(second.length > 0, 'the reroll did not return a batch')
    const blocked = new Set(first.map(candidateKey))
    assert.ok(second.every((text) => !blocked.has(candidateKey(text))), `reroll repeated a candidate: ${JSON.stringify(second)}`)

    // `2` fills the composer.
    await page.locator('[data-composer-input]').click()
    await page.keyboard.press('2')
    await page.waitForTimeout(500)
    await assertDraft(page, second[1])
    await page.screenshot({ path: join(ARTIFACTS, 'accepted.png'), clip: MAIN_AREA_CLIP })

    // Clearing restores the batch without a model call, then Tab takes the first.
    await clearComposer(page)
    if ((await page.locator('[data-dsh-baton="ready"]').count()) === 0) fail('the dock did not restore after clearing the composer')
    await page.locator('[data-composer-input]').click()
    await page.keyboard.press('Tab')
    await page.waitForTimeout(400)
    await assertDraft(page, second[0])

    // Esc dismisses and stays dismissed.
    await clearComposer(page)
    await page.locator('[data-composer-input]').click()
    await page.keyboard.press('Escape')
    await page.waitForTimeout(400)
    assert.equal(await page.locator('[data-dsh-baton="ready"]').count(), 0, 'Esc must dismiss the dock')

    // Settings → General: the toggle writes through configForms into the
    // profile patch, survives a reload, and restores.
    const patchPath = join(DSH_HOME, 'profiles', PROFILE, 'cordis.patch.yml')
    await openGeneralSettings(page)
    const toggle = await batonSwitch(page)
    assert.ok(toggle !== undefined, 'the Baton settings row is missing')
    // A previous failed run may have left the switch off; normalize first.
    if ((await toggle.getAttribute('aria-checked')) === 'false') {
      await toggle.click()
      await page.waitForTimeout(800)
    }
    assert.equal(await toggle.getAttribute('aria-checked'), 'true', 'the toggle should start enabled')
    await toggle.click()
    await page.waitForTimeout(1200)
    assert.equal(await (await batonSwitch(page)).getAttribute('aria-checked'), 'false', 'the toggle did not flip off')
    assert.match(readFileSync(patchPath, 'utf8'), /id: baton[\s\S]*?enabled:\s*false/, 'enabled=false was not written to the profile patch')
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(2200)
    await openGeneralSettings(page)
    const restored = await batonSwitch(page)
    assert.ok(restored !== undefined, 'the Baton settings row is missing after reload')
    assert.equal(await restored.getAttribute('aria-checked'), 'false', 'the toggle did not persist across reload')
    await restored.click()
    await page.waitForTimeout(1200)
    assert.equal(await (await batonSwitch(page)).getAttribute('aria-checked'), 'true', 'the toggle did not flip back')
    assert.match(readFileSync(patchPath, 'utf8'), /id: baton[\s\S]*?enabled:\s*true/, 'enabled=true was not restored')
    console.log('ok: settings toggle persists through configForms (off → reload → on)')

    assert.equal(errors.length, 0, `console errors: ${JSON.stringify(errors)}`)
    assert.ok(feedback.some((entry) => entry.status === 200 && entry.body.includes('"recorded":true')), 'accept feedback was not recorded')

    console.log(`ok: 3 candidates ${JSON.stringify(first)}`)
    console.log(`ok: kinds ${JSON.stringify(kinds)}`)
    console.log(`ok: reroll disjoint ${JSON.stringify(second)}`)
    console.log('ok: 2 / Tab fill the composer, Esc dismisses')
    console.log(`ok: feedback ${JSON.stringify(feedback)}`)
    console.log(`screenshot: ${join(ARTIFACTS, 'dock.png')}`)
  } finally {
    if (browser !== undefined) await browser.close()
    stopHost(host.child)
    const moved = [...quarantineSession(usedId, startedAt), ...quarantineNewSessions(before)]
    if (moved.length > 0) console.log(`quarantined: ${moved.join(', ')}`)
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack ?? error.message : String(error))
  process.exitCode = 1
})
