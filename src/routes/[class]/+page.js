// Bare /[class] = no room in the URL. Once rooms load, the drawer enters the topmost
// root room if one exists; otherwise main content stays empty.
export function load ({ params }) {
  return { classID: params.class }
}
