import { Router } from 'express'
import prisma from '../lib/prisma.js'
import { authenticate } from '../middleware/auth.js'

const router = Router()
router.use(authenticate)

// Verify the activity belongs to the caller (replaces RLS ownership checks).
async function ownsActivity(userId, activityId) {
  return prisma.activity.findFirst({ where: { id: activityId, user_id: userId } })
}

const MAX_LIMIT = 5000

// GET /api/logs?activity_id=...[&from=ISO&to=ISO&order=asc|desc&limit=N&slim=1]
// The caller's logs for one activity, oldest first by default. `from`/`to`
// bound datetime inclusively.
router.get('/', async (req, res, next) => {
  try {
    const { activity_id, from, to, order, limit } = req.query
    if (!activity_id || typeof activity_id !== 'string') return res.status(400).json({ error: 'activity_id required' })

    const datetime = {}
    for (const [key, op, value] of [['from', 'gte', from], ['to', 'lte', to]]) {
      if (value === undefined) continue
      const when = parseDatetime(value)
      if (!when) return res.status(400).json({ error: `${key} is not a valid date` })
      datetime[op] = when
    }
    if (order !== undefined && order !== 'asc' && order !== 'desc') {
      return res.status(400).json({ error: 'order must be asc or desc' })
    }
    let take
    if (limit !== undefined) {
      take = Number(limit)
      if (!Number.isInteger(take) || take < 1 || take > MAX_LIMIT) {
        return res.status(400).json({ error: `limit must be an integer from 1 to ${MAX_LIMIT}` })
      }
    }

    const logs = await prisma.log.findMany({
      where: { user_id: req.userId, activity_id, ...(Object.keys(datetime).length ? { datetime } : {}) },
      orderBy: { datetime: order ?? 'asc' },
      ...(take ? { take } : {}),
    })
    // slim=1 drops each log's GPS route (data.map), for callers that only
    // want the numbers: a year of runs is mostly polyline otherwise.
    if (req.query.slim === '1') {
      return res.json(logs.map((log) => {
        if (!log.data || typeof log.data !== 'object' || Array.isArray(log.data) || !('map' in log.data)) return log
        const { map: _map, ...data } = log.data
        return { ...log, data }
      }))
    }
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

// GET /api/logs/timeline?from=ISO[&to=ISO]: when the caller logged what,
// across all activities, as [{ slug, datetime, meters?, seconds? }] oldest
// first and without the log bodies (distance and duration where the log has
// them). The Trends page builds its calendar and volume charts from it.
router.get('/timeline', async (req, res, next) => {
  try {
    const from = parseDatetime(req.query.from)
    if (!from) return res.status(400).json({ error: 'from is required and must be a valid date' })
    let to
    if (req.query.to !== undefined) {
      to = parseDatetime(req.query.to)
      if (!to) return res.status(400).json({ error: 'to is not a valid date' })
    }
    const rows = await prisma.log.findMany({
      where: { user_id: req.userId, datetime: { gte: from, ...(to && { lte: to }) } },
      select: { datetime: true, data: true, activity: { select: { slug: true } } },
      orderBy: { datetime: 'asc' },
    })
    res.json(rows.map((r) => ({ slug: r.activity.slug, datetime: r.datetime, ...timelineAmounts(r.data) })))
  } catch (err) {
    next(err)
  }
})

// Distance (runs, hikes) and duration of a log, where it recorded them.
// Routes store seconds; session forms store minutes as duration or duration_min.
function timelineAmounts(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return {}
  const positive = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null)
  const meters = positive(data.distance)
  const minutes = positive(data.duration_min) ?? positive(data.duration)
  const seconds = positive(data.moving_time) ?? positive(data.elapsed_time) ?? (minutes && minutes * 60)
  return { ...(meters && { meters }), ...(seconds && { seconds }) }
}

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
