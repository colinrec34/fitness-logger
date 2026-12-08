import { format } from "date-fns";

// Shown above a manual-entry form while it is editing an existing log.
export function EditingBanner({
  datetime,
  onNew,
  onDelete,
}: {
  datetime: string;
  onNew: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="bg-blue-900/40 border border-blue-600 rounded-lg p-3 text-sm flex flex-wrap items-center justify-between gap-2">
      <span>
        Editing the entry from {format(new Date(datetime), "MMM d, yyyy 'at' h:mm a")}. Saving updates it.
      </span>
      <span className="flex gap-3 shrink-0">
        <button type="button" onClick={onNew} className="text-blue-300 hover:underline">
          Log a new one instead
        </button>
        <button type="button" onClick={onDelete} className="text-red-400 hover:underline">
          Delete
        </button>
      </span>
    </div>
  );
}

// Edit / Delete links for a row in a history list.
export function LogRowActions({ onEdit, onDelete }: { onEdit: () => void; onDelete: () => void }) {
  return (
    <div className="mt-1 flex gap-3 text-xs">
      <button type="button" onClick={onEdit} className="text-blue-300 hover:underline">
        Edit
      </button>
      <button type="button" onClick={onDelete} className="text-red-400 hover:underline">
        Delete
      </button>
    </div>
  );
}
