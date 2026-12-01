import assert from 'node:assert/strict'
import test from 'node:test'
import { ownEvents } from './actions.js'

// Minimal bubbling DOM: enough to check that an owning node stops events before its ancestors.
function el (parent = null) {
  const listeners = {}
  return {
    parent,
    addEventListener (type, fn) { (listeners[type] ||= []).push(fn) },
    removeEventListener (type, fn) { listeners[type] = (listeners[type] || []).filter(f => f !== fn) },
    fire (event) { for (const fn of listeners[event.type] || []) fn(event) }
  }
}
function dispatch (target, type) {
  let stopped = false
  const event = { type, target, stopPropagation () { stopped = true } }
  for (let n = target; n && !stopped; n = n.parent) n.fire(event)
}

function setup () {
  const board = el()
  const playbar = el(board)
  const toggle = el(playbar)
  const seen = { board: [], toggle: [] }
  for (const type of ['click', 'keydown']) {
    board.addEventListener(type, () => seen.board.push(type))
    toggle.addEventListener(type, () => seen.toggle.push(type))
  }
  return { board, playbar, toggle, seen }
}

test('clicks and keys on a control inside an owning node run the control but never reach the board', () => {
  const { board, playbar, toggle, seen } = setup()
  ownEvents(playbar)
  dispatch(toggle, 'click')
  dispatch(toggle, 'keydown')
  assert.deepEqual(seen.toggle, ['click', 'keydown'])
  assert.deepEqual(seen.board, [])

  dispatch(board, 'click')
  assert.deepEqual(seen.board, ['click'], 'clicking the board itself still reaches its handler')
})

test('destroy releases the events again', () => {
  const { playbar, toggle, seen } = setup()
  ownEvents(playbar).destroy()
  dispatch(toggle, 'click')
  assert.deepEqual(seen.board, ['click'])
})

test('update swaps which event types are owned', () => {
  const { playbar, toggle, seen } = setup()
  ownEvents(playbar).update(['keydown'])
  dispatch(toggle, 'click')
  dispatch(toggle, 'keydown')
  assert.deepEqual(seen.board, ['click'])
})
