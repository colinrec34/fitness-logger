export function metersToMiles(meters: number): number {
  return meters / 1609.34;
}

// "1h 05m 09s", or "5m 09s" under an hour.
export function formatDuration(durationSeconds: number): string {
  const total = Math.max(0, Math.round(durationSeconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = (total % 60).toString().padStart(2, "0");
  return hours > 0 ? `${hours}h ${minutes.toString().padStart(2, "0")}m ${seconds}s` : `${minutes}m ${seconds}s`;
}

// Pace as "8:30 / mi" from a duration and a distance in miles.
export function formatPace(durationSeconds?: number, miles?: number): string {
  if (!durationSeconds || !miles) return "Pace N/A";
  const perMile = Math.round(durationSeconds / miles);
  return `${Math.floor(perMile / 60)}:${(perMile % 60).toString().padStart(2, "0")} / mi`;
}
