export function isAbsoluteOrientation(event: {
  absolute?: boolean
  webkitCompassHeading?: number | null
} | null | undefined): boolean {
  return event?.absolute === true && event.webkitCompassHeading == null
}
