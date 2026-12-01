import { isFirestoreID } from '../lib/NavSideDrawer/serverMenu.js'

export const DEFAULT_HOMEPAGE_SERVER_ID = 'I90n3qyz45VmY0azjbhh'

export function loggedOutEntry (pathname) {
  return pathname === '/' ? 'homepage' : 'direct'
}

export function loggedInRootDestination (pathname, mostRecentServerID) {
  if (pathname !== '/') return null
  if (mostRecentServerID == null || mostRecentServerID === '') return null
  const serverID = isFirestoreID(mostRecentServerID)
    ? mostRecentServerID
    : DEFAULT_HOMEPAGE_SERVER_ID
  if (!isFirestoreID(serverID)) return null
  return `/${serverID}`
}

export function homepageServerPath (server) {
  const serverID = isFirestoreID(server?.id) ? server.id : DEFAULT_HOMEPAGE_SERVER_ID
  if (!isFirestoreID(serverID)) return null
  if (isFirestoreID(server?.id) && isFirestoreID(server.featuredRoomID)) {
    return `/${serverID}/${server.featuredRoomID}`
  }
  return `/${serverID}`
}

/** Bare /[class] (no room, forum, or other subpath). */
export function isBareServerPath (pathname, classID) {
  if (!classID || typeof pathname !== 'string') return false
  return pathname === `/${classID}` || pathname === `/${classID}/`
}

/**
 * First root room in drawer order. `rooms` must already be sorted by
 * classServerOrder ascending, matching the rooms listener / list.
 */
export function topmostRootRoom (rooms) {
  if (!Array.isArray(rooms)) return null
  for (const room of rooms) {
    if (room && room.parentRoomID === '' && typeof room.id === 'string' && room.id) return room
  }
  return null
}

export function defaultRoomPathForServer (classID, rooms) {
  if (!classID) return null
  const room = topmostRootRoom(rooms)
  return room ? `/${classID}/${room.id}` : null
}
