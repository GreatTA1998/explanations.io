import assert from 'node:assert/strict'
import test from 'node:test'
import { isServerInactive, splitInactiveServers } from './serverMenu.js'
import { SERVER_LAST_ACTIVITY } from './serverLastActivity.js'

const NOW = Date.parse('2026-12-25T00:00:00Z')
const daysAgo = (d) => new Date(NOW - d * 86400000).toISOString()

test('server is inactive only after more than a year without activity', () => {
  assert.equal(isServerInactive({ id: 'x', lastActivityAt: daysAgo(30) }, NOW), false)
  assert.equal(isServerInactive({ id: 'x', lastActivityAt: daysAgo(364) }, NOW), false)
  assert.equal(isServerInactive({ id: 'x', lastActivityAt: daysAgo(400) }, NOW), true)
})

test('snapshot seeds servers that have no lastActivityAt yet', () => {
  assert.equal(isServerInactive({ id: 'Em9gOOKEm4GmwJCyiqA2' }, NOW), true) // 5.12 TR1, 2023
  assert.equal(isServerInactive({ id: 'a7LJKJJD8sGwNhTDjVF7' }, NOW), false) // Elton's personal server
  assert.equal(Object.keys(SERVER_LAST_ACTIVITY).length, 57)
})

test('a fresh lastActivityAt brings a snapshot-inactive server back', () => {
  assert.equal(isServerInactive({ id: 'Em9gOOKEm4GmwJCyiqA2', lastActivityAt: daysAgo(2) }, NOW), false)
})

test('servers with no known activity date stay active', () => {
  assert.equal(isServerInactive({ id: 'brandNewServer000000' }, NOW), false)
  assert.equal(isServerInactive({ id: 'brandNewServer000000', lastActivityAt: 'not a date' }, NOW), false)
})

test('split keeps each group in its original order', () => {
  const list = [
    { id: 'a', lastActivityAt: daysAgo(1) },
    { id: 'b', lastActivityAt: daysAgo(800) },
    { id: 'c', lastActivityAt: daysAgo(10) },
    { id: 'd', lastActivityAt: daysAgo(500) }
  ]
  const { active, inactive } = splitInactiveServers(list, NOW)
  assert.deepEqual(active.map(s => s.id), ['a', 'c'])
  assert.deepEqual(inactive.map(s => s.id), ['b', 'd'])
})
