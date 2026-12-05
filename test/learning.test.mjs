import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createLearningStore, pickExamples } from '../lib/learning.js'

const records = [
  { text: 'old', kind: 'next', workspace: '/a', language: 'Chinese' },
  { text: 'other workspace', kind: 'verify', workspace: '/b', language: 'Chinese' },
  { text: 'other language', kind: 'fix', workspace: '/a', language: 'English' },
  { text: 'newest', kind: 'verify', workspace: '/a', language: 'Chinese' },
]

test('pickExamples filters by workspace and language, newest first', () => {
  assert.deepEqual(pickExamples(records, { workspace: '/a', language: 'Chinese' }), [
    { text: 'newest', kind: 'verify' },
    { text: 'old', kind: 'next' },
  ])
  assert.deepEqual(pickExamples(records, { workspace: '/a', language: 'Chinese', limit: 1 }), [{ text: 'newest', kind: 'verify' }])
  assert.deepEqual(pickExamples(records, { workspace: '/nope', language: 'Chinese' }), [])
})

test('store records acceptances, dismissals and survives a reload', () => {
  const dir = mkdtempSync(join(tmpdir(), 'baton-learning-'))
  const file = join(dir, 'learning.json')
  try {
    const store = createLearningStore({ file, limit: 2 })
    store.recordAccepted({ text: '一条', kind: 'verify' }, { workspace: '/w', language: 'Chinese' })
    store.recordAccepted({ text: '两条', kind: 'next' }, { workspace: '/w', language: 'Chinese' })
    store.recordAccepted({ text: '三条', kind: 'fix' }, { workspace: '/w', language: 'Chinese' })
    store.recordDismissed()

    assert.deepEqual(store.examples({ workspace: '/w', language: 'Chinese' }), [
      { text: '三条', kind: 'fix' },
      { text: '两条', kind: 'next' },
    ])
    assert.deepEqual(store.snapshot(), { accepted: 2, dismissed: 1 })

    const reloaded = createLearningStore({ file, limit: 2 })
    assert.deepEqual(reloaded.snapshot(), { accepted: 2, dismissed: 1 })
    assert.deepEqual(reloaded.examples({ workspace: '/w', language: 'Chinese' }), [
      { text: '三条', kind: 'fix' },
      { text: '两条', kind: 'next' },
    ])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('learning can be disabled without touching the file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'baton-learning-off-'))
  try {
    const store = createLearningStore({ file: join(dir, 'learning.json'), enabled: () => false })
    store.recordAccepted({ text: '一条', kind: 'next' }, {})
    assert.deepEqual(store.examples({}), [])
    assert.deepEqual(store.snapshot(), { accepted: 0, dismissed: 0 })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
