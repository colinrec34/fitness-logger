import { Router } from 'express'
import prisma from '../lib/prisma.js'
import { authenticate } from '../middleware/auth.js'

const router = Router()
router.use(authenticate)

// GET /api/export: everything the caller owns, as one JSON download. The
// account's email is included; the password hash is not.
router.get('/', async (req, res, next) => {
  try {
    const where = { user_id: req.userId }
    const [user, activities, locations, logs, schedules] = await Promise.all([
      prisma.user.findUnique({ where: { id: req.userId }, select: { email: true, created_at: true } }),
      prisma.activity.findMany({ where, orderBy: [{ placement_row: 'asc' }, { placement_col: 'asc' }] }),
      prisma.location.findMany({ where, orderBy: { name: 'asc' } }),
      prisma.log.findMany({ where, orderBy: { datetime: 'asc' } }),
      prisma.schedule.findMany({ where, orderBy: { effective_from: 'asc' } }),
    ])
    const stamp = new Date().toISOString().slice(0, 10)
    res.setHeader('Content-Disposition', `attachment; filename="fitness-logger-export-${stamp}.json"`)
    res.json({ exported_at: new Date().toISOString(), user, activities, locations, logs, schedules })
  } catch (err) {
    next(err)
  }
})

export default router
