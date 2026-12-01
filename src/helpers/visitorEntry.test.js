import assert from 'node:assert/strict'
import test from 'node:test'
import { defaultRoomPathForServer, isBareServerPath, topmostRootRoom } from './visitorEntry.js'

const rooms = [
  { id: 'child1', parentRoomID: 'rootB', classServerOrder: 1 },
  { id: 'rootB', parentRoomID: '', classServerOrder: 2 },
  { id: 'rootA', parentRoomID: '', classServerOrder: 3 },
  { id: 'orphan', parentRoomID: 'missing', classServerOrder: 0 }
]

test('topmost root room is the first root in list order, not a nested room', () => {
  assert.equal(topmostRootRoom(rooms)?.id, 'rootB')
  assert.equal(topmostRootRoom([]), null)
  assert.equal(topmostRootRoom(null), null)
})

test('bare server path enters the topmost room when one exists', () => {
  assert.equal(isBareServerPath('/abc', 'abc'), true)
  assert.equal(isBareServerPath('/abc/', 'abc'), true)
  assert.equal(isBareServerPath('/abc/roomid', 'abc'), false)
  assert.equal(isBareServerPath('/abc/question', 'abc'), false)
  assert.equal(defaultRoomPathForServer('abc', rooms), '/abc/rootB')
  assert.equal(defaultRoomPathForServer('abc', []), null)
  assert.equal(defaultRoomPathForServer('abc', [{ id: 'child', parentRoomID: 'x' }]), null)
})
