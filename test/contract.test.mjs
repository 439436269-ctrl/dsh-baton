import test from 'node:test'
import assert from 'node:assert/strict'
import { LIMITS, isPlaceholder, normalizeText, parseModelOutput, validateWire } from '../lib/contract.js'

test('parses a fenced JSON object', () => {
  const raw = '```json\n{"items":[{"text":"跑 pnpm test，过了就提交","kind":"verify"},{"text":"先把失败的两条修了","kind":"next"}]}\n```'
  assert.deepEqual(parseModelOutput(raw), [
    { text: '跑 pnpm test，过了就提交', kind: 'verify' },
    { text: '先把失败的两条修了', kind: 'next' },
  ])
})

test('accepts a bare array and caps at three', () => {
  const raw = JSON.stringify([
    { text: 'a1 跑测试', kind: 'verify' },
    { text: 'b2 看 diff', kind: 'next' },
    { text: 'c3 先别合', kind: 'fix' },
    { text: 'd4 再发版', kind: 'next' },
  ])
  const items = parseModelOutput(raw)
  assert.equal(items.length, LIMITS.maxCandidates)
  assert.deepEqual(items.map((item) => item.text), ['a1 跑测试', 'b2 看 diff', 'c3 先别合'])
})

test('drops placeholders that fit any turn', () => {
  for (const word of ['继续', '好的。', 'thanks', 'next step', 'OK']) {
    assert.equal(isPlaceholder(word), true, word)
  }
  const items = parseModelOutput(JSON.stringify({ items: [{ text: '继续', kind: 'next' }, { text: '跑测试', kind: 'verify' }] }))
  assert.deepEqual(items, [{ text: '跑测试', kind: 'verify' }])
})

test('drops over-long candidates instead of truncating', () => {
  const long = 'x'.repeat(LIMITS.maxChars + 1)
  const items = parseModelOutput(JSON.stringify({ items: [{ text: long, kind: 'next' }] }))
  assert.equal(items.length, 0)
})

test('dedupes by punctuation-insensitive text', () => {
  const items = parseModelOutput(
    JSON.stringify({
      items: [
        { text: '跑一下 pnpm test', kind: 'verify' },
        { text: '跑一下 pnpm test。', kind: 'verify' },
      ],
    }),
  )
  assert.equal(items.length, 1)
})

test('falls back to next for an unknown kind', () => {
  const items = parseModelOutput(JSON.stringify({ items: [{ text: '跑测试', kind: 'other' }] }))
  assert.deepEqual(items, [{ text: '跑测试', kind: 'next' }])
})

test('returns nothing for prose, empty output or malformed items', () => {
  assert.deepEqual(parseModelOutput(''), [])
  assert.deepEqual(parseModelOutput('no json here'), [])
  assert.deepEqual(parseModelOutput('{"items":"nope"}'), [])
  assert.deepEqual(parseModelOutput('{"items":[null,42,{"text":""}]}'), [])
})

test('normalizeText strips list markers and quotes', () => {
  assert.equal(normalizeText('  - “跑一下测试”  '), '跑一下测试')
  assert.equal(normalizeText('1. 先看 diff'), '先看 diff')
  assert.equal(normalizeText('line one\nline two'), 'line one line two')
})

test('validateWire never renders a malformed chip', () => {
  assert.deepEqual(validateWire(null), { enabled: false, items: [] })
  assert.deepEqual(validateWire({ enabled: true, items: [{ text: '跑测试', kind: 'verify' }, { text: 5 }] }), {
    enabled: true,
    items: [{ text: '跑测试', kind: 'verify' }],
  })
  assert.deepEqual(validateWire({ enabled: true, items: 'nope' }), { enabled: true, items: [] })
})
