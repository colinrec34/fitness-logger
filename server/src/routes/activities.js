import { Router } from 'express'
import { Prisma } from '@prisma/client'
import prisma from '../lib/prisma.js'
import { authenticate } from '../middleware/auth.js'
import { ACTIVITY_TYPES, activityType, cleanDisplayName, MAX_DISPLAY_NAME } from '../lib/activityTypes.js'

const router = Router()
router.use(authenticate)

// List the current user's activities.
router.get('/', async (req, res, next) => {
  try {
    const activities = await prisma.activity.findMany({
      where: { user_id: req.userId },
      orderBy: [{ placement_row: 'asc' }, { placement_col: 'asc' }],
    })
    res.json(activities)
  } catch (err) {
    next(err)
  }
})

// The activity types that can be added, for the Settings "add" list.
router.get('/types', (req, res) => {
  res.json(ACTIVITY_TYPES)
})

// Add one of the known activity types. It goes last in the ordering;
// display_name defaults to the type's own name.
router.post('/', async (req, res, next) => {
  try {
    const type = activityType(req.body.slug)
    if (!type) return res.status(400).json({ error: 'Unknown activity type' })
    let display_name = type.display_name
    if (req.body.display_name !== undefined) {
      display_name = cleanDisplayName(req.body.display_name)
      if (!display_name) return res.status(400).json({ error: `display_name must be 1-${MAX_DISPLAY_NAME} characters` })
    }
    const last = await prisma.activity.aggregate({ where: { user_id: req.userId }, _max: { placement_row: true } })
    const activity = await prisma.activity.create({
      data: {
        user_id: req.userId,
        slug: type.slug,
        display_name,
        placement_row: (last._max.placement_row ?? -1) + 1,
        placement_col: 0,
      },
    })
    res.status(201).json(activity)
  } catch (err) {
    // Unique (user_id, slug), or a placement taken by a concurrent add.
    if (err.code === 'P2002') return res.status(409).json({ error: 'You already have that activity' })
    next(err)
  }
})

// Replace the navbar/card ordering: body is { slugs: [...] } listing every
// activity in the desired order. Placements are renumbered to row=index, col=0.
// The (user_id, placement_row, placement_col) unique constraint is checked
// per-row, so shift everything out of the way before assigning final values.
router.put('/order', async (req, res, next) => {
  try {
    const { slugs } = req.body
    if (!Array.isArray(slugs) || !slugs.every((s) => typeof s === 'string'))
      return res.status(400).json({ error: 'slugs array required' })
    const existing = await prisma.activity.findMany({ where: { user_id: req.userId } })
    const known = new Set(existing.map((a) => a.slug))
    if (slugs.length !== known.size || !slugs.every((s) => known.has(s)))
      return res.status(400).json({ error: 'slugs must list every activity exactly once' })
    await prisma.$transaction([
      prisma.activity.updateMany({
        where: { user_id: req.userId },
        data: { placement_row: { increment: 1000 } },
      }),
      ...slugs.map((slug, i) =>
        prisma.activity.updateMany({
          where: { user_id: req.userId, slug },
          data: { placement_row: i, placement_col: 0 },
        })
      ),
    ])
    const activities = await prisma.activity.findMany({
      where: { user_id: req.userId },
      orderBy: [{ placement_row: 'asc' }, { placement_col: 'asc' }],
    })
    res.json(activities)
  } catch (err) {
    next(err)
  }
})

router.patch('/:id', async (req, res, next) => {
  try {
    const existing = await prisma.activity.findFirst({ where: { id: req.params.id, user_id: req.userId } })
    if (!existing) return res.status(404).json({ error: 'Activity not found' })
    const { is_active, placement_row, placement_col, settings } = req.body
    let display_name
    if (req.body.display_name !== undefined) {
      display_name = cleanDisplayName(req.body.display_name)
      if (!display_name) return res.status(400).json({ error: `display_name must be 1-${MAX_DISPLAY_NAME} characters` })
    }
    if (is_active !== undefined && typeof is_active !== 'boolean')
      return res.status(400).json({ error: 'is_active must be true or false' })
    // Settings hold unrelated keys (counts_as_workout, per-activity options),
    // so a PATCH merges into them; send a key as null to remove it, or
    // settings: null to clear everything.
    let mergedSettings = settings
    if (settings && typeof settings === 'object' && !Array.isArray(settings)) {
      const base = existing.settings && typeof existing.settings === 'object' && !Array.isArray(existing.settings) ? existing.settings : {}
      mergedSettings = Object.fromEntries(Object.entries({ ...base, ...settings }).filter(([, v]) => v !== null))
    } else if (settings === null) {
      mergedSettings = Prisma.DbNull
    } else if (settings !== undefined) {
      return res.status(400).json({ error: 'settings must be an object or null' })
    }
    const activity = await prisma.activity.update({
      where: { id: req.params.id },
      data: {
        ...(display_name !== undefined && { display_name }),
        ...(is_active !== undefined && { is_active }),
        ...(placement_row !== undefined && { placement_row }),
        ...(placement_col !== undefined && { placement_col }),
        ...(settings !== undefined && { settings: mergedSettings }),
      },
    })
    res.json(activity)
  } catch (err) {
    next(err)
  }
})

export default router
