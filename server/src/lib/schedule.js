// Pure helpers for the weekly workout schedule: validating a plan, bucketing
// logs into local calendar days, and scoring each day + the streak. No Prisma
// here so it can be exercised directly (see scripts/schedule-test.mjs).
//
// Dates are handled as "YYYY-MM-DD" strings throughout; arithmetic goes
// through UTC so DST never shifts a day.

// Activities that never count as a workout unless their settings opt in
// (the smart scale logs weight daily, which would fake a perfect streak).
const NON_WORKOUT_SLUGS = new Set(['weight'])

export function countsAsWorkout(activity) {
  const flag = activity?.settings?.counts_as_workout
  if (typeof flag === 'boolean') return flag
  return !NON_WORKOUT_SLUGS.has(activity.slug)
}

export function isValidTimezone(tz) {
  if (typeof tz !== 'string' || !tz) return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz })
    return true
  } catch {
    return false
  }
}

const formatters = new Map()
// Local calendar date ("YYYY-MM-DD") of an instant in the given zone.
export function localDate(instant, tz) {
  let fmt = formatters.get(tz)
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' })
    formatters.set(tz, fmt)
  }
  return fmt.format(new Date(instant))
}

export function addDays(date, n) {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

// ISO weekday: 1 = Monday ... 7 = Sunday.
export function isoWeekday(date) {
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay()
  return dow === 0 ? 7 : dow
}

export function weekStart(date) {
  return addDays(date, 1 - isoWeekday(date))
}

export function isDateString(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`))
}

// Validate + normalise a `days` object against the user's workout slugs.
// Returns { days } or { error }. Empty arrays and missing weekdays become "rest".
export function normalizeDays(days, workoutSlugs) {
  if (!days || typeof days !== 'object' || Array.isArray(days)) return { error: 'days must be an object' }
  const known = new Set(workoutSlugs)
  const out = {}
  for (const key of Object.keys(days)) {
    if (!/^[1-7]$/.test(key)) return { error: `invalid weekday key "${key}" (use "1"-"7", Monday = 1)` }
  }
  for (let wd = 1; wd <= 7; wd++) {
    const v = days[String(wd)]
    if (v === undefined || v === null || v === 'rest') {
      out[wd] = 'rest'
    } else if (v === 'any') {
      out[wd] = 'any'
    } else if (Array.isArray(v)) {
      if (!v.every((s) => typeof s === 'string')) return { error: `weekday ${wd}: slugs must be strings` }
      const unknown = v.filter((s) => !known.has(s))
      if (unknown.length) return { error: `weekday ${wd}: unknown or non-workout activity ${unknown.join(', ')}` }
      const unique = [...new Set(v)]
      out[wd] = unique.length ? unique : 'rest'
    } else {
      return { error: `weekday ${wd}: expected "rest", "any" or an array of activity slugs` }
    }
  }
  return { days: out }
}

// Which schedule version governs `date`: the newest with effective_from <= date.
// `versions` must be sorted ascending by effective_from ("YYYY-MM-DD").
function versionFor(versions, date) {
  let found = null
  for (const v of versions) {
    if (v.effective_from <= date) found = v
    else break
  }
  return found
}

// Score one day. `done` is the list of workout slugs logged that local day.
//   met      - did a planned activity (or anything, on an "any" day)
//   swapped  - planned something specific, did a different workout instead
//   bonus    - worked out on a rest day
//   rest     - rest day, nothing logged
//   pending  - today, planned, nothing logged yet
//   missed   - past planned day with no workout
//   upcoming - future day
export function dayStatus(planned, done, date, today) {
  if (date > today) return 'upcoming'
  if (planned === 'rest') return done.length ? 'bonus' : 'rest'
  if (planned === 'any') return done.length ? 'met' : date === today ? 'pending' : 'missed'
  if (done.some((s) => planned.includes(s))) return 'met'
  if (done.length) return 'swapped'
  return date === today ? 'pending' : 'missed'
}

// Workout days keep the streak growing, rest/pending days hold it, and only a
// missed planned day resets it.
const STREAK_EXTENDS = new Set(['met', 'swapped', 'bonus'])

/**
 * Build the adherence report.
 * @param versions  [{ effective_from: "YYYY-MM-DD", timezone, days }] ascending
 * @param logs      [{ datetime: Date|string, slug }] workout logs only
 * @param range     { from, to } "YYYY-MM-DD", inclusive
 * @param now       Date (injectable for tests)
 */
export function buildAdherence(versions, logs, range, now = new Date()) {
  if (!versions.length) {
    return { timezone: null, today: null, days: [], currentStreak: 0, bestStreak: 0 }
  }
  // Logs are bucketed with the current plan's timezone; per-version zones
  // would let one workout land on two different days across an edit.
  const tz = versions[versions.length - 1].timezone
  const today = localDate(now, tz)

  const doneByDate = new Map()
  for (const log of logs) {
    const d = localDate(log.datetime, tz)
    if (!doneByDate.has(d)) doneByDate.set(d, new Set())
    doneByDate.get(d).add(log.slug)
  }

  const scored = new Map()
  let current = 0
  let best = 0
  const start = versions[0].effective_from
  const end = range.to > today ? range.to : today
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const version = versionFor(versions, d)
    const planned = version.days[String(isoWeekday(d))] ?? 'rest'
    const done = [...(doneByDate.get(d) ?? [])].sort()
    const status = dayStatus(planned, done, d, today)
    scored.set(d, { date: d, weekday: isoWeekday(d), planned, done, status })
    if (d <= today) {
      if (STREAK_EXTENDS.has(status)) current++
      else if (status === 'missed') current = 0
      if (current > best) best = current
    }
  }

  const days = []
  for (let d = range.from; d <= range.to; d = addDays(d, 1)) {
    // Days before the first plan existed aren't scored.
    days.push(
      scored.get(d) ?? {
        date: d,
        weekday: isoWeekday(d),
        planned: null,
        done: [...(doneByDate.get(d) ?? [])].sort(),
        status: 'unscheduled',
      }
    )
  }

  return { timezone: tz, today, days, currentStreak: current, bestStreak: best }
}
