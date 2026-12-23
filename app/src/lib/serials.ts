export function normalizeSerial(serial: string | null | undefined) {
  return (serial ?? '').trim().toUpperCase()
}

/**
 * The shop often types just the last 4 of a serial. Returns a lookup that turns
 * those into the full serial, but only when exactly one drone of the same make
 * ends in them; otherwise the short one stays its own drone.
 */
export function serialMatcher(tickets: { serial: string | null; make: string | null }[]) {
  const makes = new Map<string, Set<string>>()
  for (const t of tickets) {
    const key = normalizeSerial(t.serial)
    if (!key) continue
    if (!makes.has(key)) makes.set(key, new Set())
    if (t.make) makes.get(key)!.add(t.make.trim().toUpperCase())
  }
  const full = new Map<string, string>()
  for (const [short, shortMakes] of makes) {
    if (short.length !== 4) continue
    const matches = [...makes].filter(([s, m]) => s.length > 4 && s.endsWith(short) && [...m].some((x) => shortMakes.has(x)))
    if (matches.length === 1) full.set(short, matches[0][0])
  }
  return (serial: string | null | undefined) => {
    const key = normalizeSerial(serial)
    return full.get(key) ?? key
  }
}
