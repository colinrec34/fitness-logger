import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { format, formatDistanceToNow } from "date-fns";

export interface ActivityCardRow {
  label: string;
  value: ReactNode;
}

interface Props {
  // Page the card belongs to, e.g. "/running"; the title links there.
  href: string;
  emoji: string;
  // Adds a "Log" shortcut to the page's form, with this accessible name
  // ("Log basketball"). Left out for imported activities.
  logLabel?: string;
  // What to call the card before there is a log to name it after.
  fallbackTitle: string;
  // "loading", "error", or a message to show instead of a log (the empty state).
  status?: "loading" | "error" | { empty: string };
  // The rest describe the latest log and are ignored while `status` is set.
  title?: string;
  when?: Date;
  map?: ReactNode;
  rows?: ActivityCardRow[];
  notes?: string;
}

// The one dashboard card every activity uses for its latest log: emoji +
// place or name, when, an optional map, a few numbers, and notes.
export default function ActivityCard({ href, emoji, logLabel, fallbackTitle, status, title, when, map, rows = [], notes }: Props) {
  const heading = `${emoji} ${status ? fallbackTitle : (title ?? fallbackTitle)}`;
  return (
    <div className="bg-slate-800 rounded-lg p-5 shadow-lg text-white h-full w-full">
      <div className="flex items-start justify-between gap-3 mb-1">
        <h3 className="text-lg font-bold min-w-0">
          <Link to={href} className="hover:text-yellow-300 transition">
            {heading}
          </Link>
        </h3>
        {logLabel && (
          <Link to={href} aria-label={logLabel} className="shrink-0 bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium px-3 py-1 rounded">
            + Log
          </Link>
        )}
      </div>
      {status === "loading" ? (
        <p className="text-gray-400 italic">Loading...</p>
      ) : status === "error" ? (
        <p className="text-red-400 italic">Couldn't load the latest entry.</p>
      ) : status ? (
        <p className="text-gray-400 italic">{status.empty}</p>
      ) : (
        <>
          {when && (
            <p className="text-sm text-gray-400 mb-3">
              {format(when, "MMMM d, yyyy")} · {formatDistanceToNow(when, { addSuffix: true })}
            </p>
          )}
          {map && <div className="h-56 rounded-lg overflow-hidden mb-3">{map}</div>}
          <ul className="text-gray-300 text-sm space-y-1">
            {rows.map((row) => (
              <li key={row.label}>
                <strong>{row.label}:</strong> {row.value}
              </li>
            ))}
          </ul>
          {notes && <p className="mt-3 text-gray-400 italic whitespace-pre-line">“{notes}”</p>}
        </>
      )}
    </div>
  );
}
