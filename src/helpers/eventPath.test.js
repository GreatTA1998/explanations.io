import assert from 'node:assert/strict'
import test from 'node:test'
import { eventPassedThrough } from './eventPath.js'

const el = (className, parent = null) => ({
  className,
  parentNode: parent,
  isConnected: true,
  matches: (selector) => selector === '.' + className,
  closest (selector) {
    if (!this.isConnected) return null
    for (let n = this; n; n = n.parentNode) if (n.matches(selector)) return n
    return null
  }
})

test('click on a playbar control is recognised even after its icon was detached by a re-render', () => {
  const surface = el('board-surface')
  const playbar = el('playbar', surface)
  const button = el('panel-toggle', playbar)
  const iconPath = el('glyph', button)
  const event = { target: iconPath, composedPath: () => [iconPath, button, playbar, surface] }

  // The toggle's own listener re-renders the {#if open} icon, detaching the target.
  iconPath.isConnected = false
  assert.equal(iconPath.closest('.playbar'), null, 'old closest() guard misses it')
  assert.equal(eventPassedThrough(event, '.playbar'), true)
})

test('click on the board itself is not treated as a playbar click', () => {
  const surface = el('board-surface')
  const canvas = el('canvas', surface)
  const event = { target: canvas, composedPath: () => [canvas, surface] }
  assert.equal(eventPassedThrough(event, '.playbar'), false)
})

test('falls back to target.closest and tolerates a missing event', () => {
  const playbar = el('playbar')
  const button = el('speed-btn', playbar)
  assert.equal(eventPassedThrough({ target: button }, '.playbar'), true)
  assert.equal(eventPassedThrough(undefined, '.playbar'), false)
})
