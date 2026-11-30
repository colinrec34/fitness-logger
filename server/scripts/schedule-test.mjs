// Unit checks for the pure schedule/adherence logic (no server or DB needed):
//   node scripts/schedule-test.mjs
import {
  addDays,
  buildAdherence,
  countsAsWorkout,
  dayStatus,
  isoWeekday,
  localDate,
  normalizeDays,
  weekStart,
} from '../src/lib/schedule.js'

let failures = 0
function eq(actual, expected, msg) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  if (ok) console.log(`ok: ${msg}`)
  else {
    failures++
    console.error(`FAIL: ${msg}\n  expected ${JSON.stringify(expected)}\n  got      ${JSON.stringify(actual)}`)
  }
}

// Date helpers
eq(isoWeekday('2026-11-30'), 1, '2026-11-30 is a Monday')
eq(isoWeekday('2026-11-29'), 7, '2026-11-29 is a Sunday')
eq(weekStart('2026-11-29'), '2026-11-23', 'week of a Sunday starts the previous Monday')
eq(addDays('2026-03-07', 2), '2026-03-09', 'addDays crosses US DST start without drift')
eq(localDate('2026-11-29T03:30:00Z', 'America/Chicago'), '2026-11-28', '9:30pm Chicago is still the previous day')
eq(localDate('2026-11-29T03:30:00Z', 'UTC'), '2026-11-29', 'same instant in UTC is the next day')

// Workout classification
eq(countsAsWorkout({ slug: 'weight' }), false, 'weight is not a workout by default')
eq(countsAsWorkout({ slug: 'lifting' }), true, 'lifting is a workout')
eq(countsAsWorkout({ slug: 'weight', settings: { counts_as_workout: true } }), true, 'settings can opt weight in')
eq(countsAsWorkout({ slug: 'golfing', settings: { counts_as_workout: false } }), false, 'settings can opt an activity out')

// Validation
eq(
  normalizeDays({ 1: ['lifting', 'lifting'], 3: 'any', 5: [] }, ['lifting', 'running']).days,
  { 1: ['lifting'], 2: 'rest', 3: 'any', 4: 'rest', 5: 'rest', 6: 'rest', 7: 'rest' },
  'normalizeDays dedupes, fills missing days and empty arrays with rest'
)
eq(!!normalizeDays({ 1: ['weight'] }, ['lifting']).error, true, 'non-workout slug is rejected')
eq(!!normalizeDays({ 8: 'any' }, ['lifting']).error, true, 'weekday 8 is rejected')
eq(!!normalizeDays({ 1: 'sometimes' }, ['lifting']).error, true, 'unknown day value is rejected')

// Day status
const T = '2026-11-25'
eq(dayStatus(['lifting'], ['lifting', 'running'], '2026-11-24', T), 'met', 'planned activity done -> met')
eq(dayStatus(['lifting'], ['basketball'], '2026-11-24', T), 'swapped', 'different workout -> swapped')
eq(dayStatus(['lifting'], [], '2026-11-24', T), 'missed', 'nothing on a past planned day -> missed')
eq(dayStatus(['lifting'], [], T, T), 'pending', 'nothing yet today -> pending')
eq(dayStatus('any', ['tennis'], '2026-11-24', T), 'met', 'any workout satisfies an any day')
eq(dayStatus('rest', [], '2026-11-24', T), 'rest', 'rest day with nothing -> rest')
eq(dayStatus('rest', ['running'], '2026-11-24', T), 'bonus', 'workout on a rest day -> bonus')
eq(dayStatus('any', [], '2026-11-26', T), 'upcoming', 'future day -> upcoming')

// Full report: plan starts Mon 2026-11-16 (Mon lift, Wed run, Fri any, rest otherwise).
const plan = { 1: ['lifting'], 2: 'rest', 3: ['running'], 4: 'rest', 5: 'any', 6: 'rest', 7: 'rest' }
const versions = [{ effective_from: '2026-11-16', timezone: 'America/Chicago', days: plan }]
const at = (date, hourUtc = 18) => `${date}T${String(hourUtc).padStart(2, '0')}:00:00Z`
const logs = [
  { datetime: at('2026-11-16'), slug: 'lifting' }, // Mon met
  { datetime: at('2026-11-18'), slug: 'running' }, // Wed met
  // Fri 11-20 missed
  { datetime: at('2026-11-23'), slug: 'lifting' }, // Mon met
  { datetime: at('2026-11-24'), slug: 'tennis' }, // Tue bonus
  { datetime: at('2026-11-26', 3), slug: 'basketball' }, // Wed 9pm Chicago -> swapped
]
const now = new Date('2026-11-27T15:00:00Z') // Fri morning in Chicago
const report = buildAdherence(versions, logs, { from: '2026-11-23', to: '2026-11-29' }, now)
eq(report.today, '2026-11-27', 'today is computed in the plan timezone')
eq(
  report.days.map((d) => d.status),
  ['met', 'bonus', 'swapped', 'rest', 'pending', 'upcoming', 'upcoming'],
  'week statuses: late-evening log lands on the right local day'
)
eq(report.currentStreak, 3, 'streak counts met/bonus/swapped since the missed Friday, rest days hold it')
eq(report.bestStreak, 3, 'best streak')

// Versioning: switching Monday to rest from 11-23 doesn't rewrite 11-16.
const v2 = [...versions, { effective_from: '2026-11-23', timezone: 'America/Chicago', days: { ...plan, 1: 'rest' } }]
const r2 = buildAdherence(v2, [], { from: '2026-11-16', to: '2026-11-23' }, now)
eq(r2.days[0].status, 'missed', 'old Monday judged by the old plan')
eq(r2.days.at(-1).status, 'rest', 'new Monday judged by the new plan')

// Before any plan
const r3 = buildAdherence(versions, logs, { from: '2026-11-14', to: '2026-11-16' }, now)
eq(r3.days.map((d) => d.status), ['unscheduled', 'unscheduled', 'met'], 'days before the first plan are unscheduled')
eq(buildAdherence([], logs, { from: '', to: '' }, now).currentStreak, 0, 'no plan -> zero streak')

if (failures) {
  console.error(`\n${failures} failure(s)`)
  process.exit(1)
}
console.log('\nAll schedule checks passed.')
