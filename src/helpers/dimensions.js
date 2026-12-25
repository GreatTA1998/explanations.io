import { HEIGHTS, ASPECT_RATIO } from '/src/helpers/CONSTANTS.js'

// One size for live blackboards, videos and animations: as wide as the column,
// or as wide as fits the height left under the board's header row.
export function getBoardWidth ({ containerWidth, containerHeight }) {
  return Math.min(containerWidth, (containerHeight - HEIGHTS.BOARD_CHANGER) * ASPECT_RATIO)
}
