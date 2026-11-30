import { Router } from 'express'
import prisma from '../lib/prisma.js'
import { authenticate } from '../middleware/auth.js'
import {
  addDays,
  buildAdherence,
  countsAsWorkout,
  isDateString,
  isValidTimezone,
  localDate,
  normalizeDays,
  weekStart,
} from '../lib/schedule.js'

const router = Router()
router.use(authenticate)

const MAX_RANGE_DAYS = 400

const toDateString = (d) => d.toISOString().slice(0, 10)

function serialize(version) {
  return {
    effective_from: toDateString(version.effective_from),
    timezone: version.timezone,
    days: version.days,
  }
}

async function workoutActivities(userId) {
  const activities = await prisma.activity.findMany({
    where: { user_id: userId },
    orderBy: [{ placement_row: 'asc' }, { placement_col: 'asc' }],
  })
  return activities.filter(countsAsWorkout)
}

async function versionsFor(userId) {
  const rows = await prisma.schedule.findMany({
    where: { user_id: userId },
    orderBy: { effective_from: 'asc' },
  })
  return rows.map(serialize)
}

// GET /api/schedule: the current plan (null if none yet) plus the activities
// that can be scheduled.
router.get('/', async (req, res, next) => {
  try {
    const [versions, activities] = await Promise.all([versionsFor(req.userId), workoutActivities(req.userId)])
    res.json({
      schedule: versions.at(-1) ?? null,
      workout_activities: activities.map((a) => ({ id: a.id, slug: a.slug, display_name: a.display_name, is_active: a.is_active })),
    })
  } catch (err) {
    next(err)
  }
})

// PUT /api/schedule { timezone, days }: saves the plan as a version effective
// from today (in that timezone), replacing any version already saved today.
router.put('/', async (req, res, next) => {
  try {
    const { timezone, days } = req.body
    if (!isValidTimezone(timezone)) return res.status(400).json({ error: 'valid IANA timezone required' })
    const activities = await workoutActivities(req.userId)
    const result = normalizeDays(days, activities.map((a) => a.slug))
    if (result.error) return res.status(400).json({ error: result.error })

    const today = new Date(`${localDate(new Date(), timezone)}T00:00:00Z`)
    const [, saved] = await prisma.$transaction([
      // A timezone change can make "today" earlier than an existing version.
      prisma.schedule.deleteMany({ where: { user_id: req.userId, effective_from: { gt: today } } }),
      prisma.schedule.upsert({
        where: { user_id_effective_from: { user_id: req.userId, effective_from: today } },
        update: { timezone, days: result.days },
        create: { user_id: req.userId, effective_from: today, timezone, days: result.days },
      }),
    ])
    res.json({ schedule: serialize(saved) })
  } catch (err) {
    next(err)
  }
})

// GET /api/schedule/adherence?from=YYYY-MM-DD&to=YYYY-MM-DD: per-day plan vs.
// what was logged, plus the current and best streaks. Defaults to this week
// (Monday to Sunday).
router.get('/adherence', async (req, res, next) => {
  try {
    const versions = await versionsFor(req.userId)
    if (!versions.length) {
      return res.json(buildAdherence([], [], { from: '', to: '' }))
    }
    const tz = versions.at(-1).timezone
    const today = localDate(new Date(), tz)
    const from = req.query.from ?? weekStart(today)
    const to = req.query.to ?? addDays(weekStart(today), 6)
    if (!isDateString(from) || !isDateString(to) || from > to) {
      return res.status(400).json({ error: 'from/to must be YYYY-MM-DD with from <= to' })
    }
    if (to > addDays(from, MAX_RANGE_DAYS)) {
      return res.status(400).json({ error: `range is limited to ${MAX_RANGE_DAYS} days` })
    }

    const activities = await workoutActivities(req.userId)
    const slugById = new Map(activities.map((a) => [a.id, a.slug]))
    // Streaks need every day since the first plan; pad by two days so no
    // timezone offset can drop a log off either edge.
    const earliest = from < versions[0].effective_from ? from : versions[0].effective_from
    const rows = await prisma.log.findMany({
      where: {
        user_id: req.userId,
        activity_id: { in: [...slugById.keys()] },
        datetime: {
          gte: new Date(`${addDays(earliest, -2)}T00:00:00Z`),
          lt: new Date(`${addDays(to > today ? to : today, 2)}T00:00:00Z`),
        },
      },
      select: { datetime: true, activity_id: true },
    })
    const logs = rows.map((r) => ({ datetime: r.datetime, slug: slugById.get(r.activity_id) }))
    res.json(buildAdherence(versions, logs, { from, to }))
  } catch (err) {
    next(err)
  }
})

export default router
