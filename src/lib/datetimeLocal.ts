const pad = (n: number) => n.toString().padStart(2, "0");

// Formats a Date (or ISO string) for <input type="datetime-local">, in the
// browser's local zone, to the minute.
export function toDatetimeLocal(value: Date | string): string {
  const d = new Date(value);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function currentDatetimeLocal(): string {
  return toDatetimeLocal(new Date());
}
