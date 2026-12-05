import test from 'node:test'
import assert from 'node:assert/strict'
import { admitCandidates, admitRequest } from '../lib/http.js'

const headers = new Headers()

test('0.2.2: resolves connection.admit', () => {
  const connection = { admit: () => ({ peer: { principal: { kind: 'owner' } } }) }
  const ctx = { get: (name) => (name === 'connection' ? connection : undefined), connection }
  assert.equal(admitCandidates(ctx).length, 1)
  assert.equal(admitRequest(ctx, headers).peer.principal.kind, 'owner')
})

test('0.2.3: prefers the connection.authentication service', () => {
  const auth = { admit: () => 'auth' }
  const connection = { admit: () => 'legacy' }
  const ctx = {
    get: (name) => (name === 'connection.authentication' ? auth : name === 'connection' ? connection : undefined),
    connection,
  }
  assert.equal(admitRequest(ctx, headers), 'auth')
})

test('0.2.3: falls back to the authentication property when the service is not registered', () => {
  const connection = {
    authenticate: true,
    get authentication() {
      return { admit: () => 'property' }
    },
  }
  const ctx = { get: (name) => (name === 'connection' ? connection : undefined), connection }
  assert.equal(admitRequest(ctx, headers), 'property')
})

test('falls through a throwing legacy admit to the sub-service', () => {
  const connection = {
    admit() {
      throw new Error('cannot get property "connection.authentication" without inject')
    },
    get authentication() {
      return { admit: () => 'auth' }
    },
  }
  const ctx = { get: (name) => (name === 'connection' ? connection : undefined), connection }
  assert.equal(admitRequest(ctx, headers), 'auth')
})

test('throws when no admission function exists', () => {
  const ctx = { get: () => undefined }
  assert.throws(() => admitRequest(ctx, headers), /connection\.admit is unavailable/)
})
