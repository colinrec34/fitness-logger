import { Router } from 'express'
import prisma from '../lib/prisma.js'
import { authenticate } from '../middleware/auth.js'

const router = Router()
router.use(authenticate)

// Verify the activity belongs to the caller (replaces RLS ownership checks).
async function ownsActivity(userId, activityId) {
  return prisma.activity.findFirst({ where: { id: activityId, user_id: userId } })
}

// GET /api/logs?activity_id=... — the caller's logs for one activity, oldest first.
router.get('/', async (req, res, next) => {
  try {
    const { activity_id } = req.query
    if (!activity_id) return res.status(400).json({ error: 'activity_id required' })
    const logs = await prisma.log.findMany({
      where: { user_id: req.userId, activity_id },
      orderBy: { datetime: 'asc' },
    })
    res.json(logs)
  } catch (err) {
    next(err)
  }
})

// GET /api/logs/latest: the caller's most recent log time per activity, as
// [{ slug, datetime }] newest first. Home uses it to order the outdoor cards.
router.get('/latest', async (req, res, next) => {
  try {
    const [groups, activities] = await Promise.all([
      prisma.log.groupBy({
        by: ['activity_id'],
        where: { user_id: req.userId },
        _max: { datetime: true },
      }),
      prisma.activity.findMany({ where: { user_id: req.userId }, select: { id: true, slug: true } }),
    ])
    const slugById = new Map(activities.map((a) => [a.id, a.slug]))
    const latest = groups
      .map((g) => ({ slug: slugById.get(g.activity_id), datetime: g._max.datetime }))
      .filter((r) => r.slug && r.datetime)
      .sort((a, b) => b.datetime - a.datetime)
    res.json(latest)
  } catch (err) {
    next(err)
  }
})

// A location may only be attached if it is the caller's own. Returns an error
// string, or null when location_id is absent/valid.
async function locationError(userId, locationId) {
  if (locationId === undefined || locationId === null) return null
  if (typeof locationId !== 'string') return 'location_id must be a string'
  const found = await prisma.location.findFirst({ where: { id: locationId, user_id: userId } })
  return found ? null : 'Location not found'
}

function parseDatetime(value) {
  const when = new Date(value)
  return Number.isNaN(when.getTime()) ? null : when
}

// Upsert a log (matches the client's upsert on the (activity_id, datetime) key).
router.post('/', async (req, res, next) => {
  try {
    const { activity_id, datetime, data, location_id } = req.body
    if (!activity_id || !datetime || data === undefined) {
      return res.status(400).json({ error: 'activity_id, datetime and data required' })
    }
    const when = parseDatetime(datetime)
    if (!when) return res.status(400).json({ error: 'datetime is not a valid date' })
    if (!(await ownsActivity(req.userId, activity_id))) {
      return res.status(404).json({ error: 'Activity not found' })
    }
    const locErr = await locationError(req.userId, location_id)
    if (locErr) return res.status(400).json({ error: locErr })
    const log = await prisma.log.upsert({
      where: { activity_id_datetime: { activity_id, datetime: when } },
      update: { data, location_id: location_id ?? null },
      create: { user_id: req.userId, activity_id, datetime: when, data, location_id: location_id ?? null },
    })
    res.json(log)
  } catch (err) {
    next(err)
  }
})

// Edit one log in place. Any of datetime, data, location_id may be sent;
// omitted fields are left alone (location_id: null clears it).
router.patch('/:id', async (req, res, next) => {
  try {
    const existing = await prisma.log.findFirst({ where: { id: req.params.id, user_id: req.userId } })
    if (!existing) return res.status(404).json({ error: 'Log not found' })
    const { datetime, data, location_id } = req.body
    const update = {}
    if (datetime !== undefined) {
      const when = parseDatetime(datetime)
      if (!when) return res.status(400).json({ error: 'datetime is not a valid date' })
      update.datetime = when
    }
    if (data !== undefined) {
      if (data === null) return res.status(400).json({ error: 'data cannot be null' })
      update.data = data
    }
    if (location_id !== undefined) {
      const locErr = await locationError(req.userId, location_id)
      if (locErr) return res.status(400).json({ error: locErr })
      update.location_id = location_id
    }
    const log = await prisma.log.update({ where: { id: existing.id }, data: update })
    res.json(log)
  } catch (err) {
    if (err?.code === 'P2002') {
      return res.status(409).json({ error: 'Another entry for this activity already exists at that exact time' })
    }
    next(err)
  }
})

router.delete('/:id', async (req, res, next) => {
  try {
    const existing = await prisma.log.findFirst({ where: { id: req.params.id, user_id: req.userId } })
    if (!existing) return res.status(404).json({ error: 'Log not found' })
    await prisma.log.delete({ where: { id: req.params.id } })
    res.json({ ok: true })
  } catch (err) {
    next(err)
  }
})

export default router
