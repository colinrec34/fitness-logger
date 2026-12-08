// The activity types the frontend has a page for (src/pages/activities/
// registry.tsx). A user can only add these: any other slug would get a navbar
// link with nothing behind it. `imported` types have no entry form; their logs
// arrive through the Health Auto Export / Strava ingest, which is configured
// for one account.
export const ACTIVITY_TYPES = [
  { slug: 'weight', display_name: 'Weight' },
  { slug: 'lifting', display_name: 'Lifting' },
  { slug: 'running', display_name: 'Running', imported: true },
  { slug: 'hiking', display_name: 'Hiking', imported: true },
  { slug: 'surfing', display_name: 'Surfing' },
  { slug: 'skiing', display_name: 'Skiing' },
  { slug: 'snorkeling', display_name: 'Snorkeling' },
  { slug: 'basketball', display_name: 'Basketball' },
  { slug: 'volleyball', display_name: 'Volleyball' },
  { slug: 'tennis', display_name: 'Tennis' },
  { slug: 'golfing', display_name: 'Golfing' },
]

export const activityType = (slug) => ACTIVITY_TYPES.find((t) => t.slug === slug)

// What a new account starts with, in placement order. Everything else is
// added from Settings.
export const STARTER_SLUGS = ['weight', 'lifting']

export const MAX_DISPLAY_NAME = 40

// Returns the trimmed name, or null if it isn't usable.
export function cleanDisplayName(value) {
  if (typeof value !== 'string') return null
  const name = value.trim()
  return name && name.length <= MAX_DISPLAY_NAME ? name : null
}
