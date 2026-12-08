import { useEffect, useState } from "react";
import { dismissToast, subscribeToasts } from "../lib/toast";
import type { ToastItem } from "../lib/toast";

export default function Toaster() {
  const [items, setItems] = useState<ToastItem[]>([]);
  useEffect(() => subscribeToasts(setItems), []);

  return (
    <div
      className="fixed bottom-4 inset-x-4 sm:inset-x-auto sm:right-4 z-[2000] flex flex-col gap-2 sm:w-80"
      role="status"
      aria-live="polite"
    >
      {items.map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={() => dismissToast(t.id)}
          className={`text-left text-sm text-white rounded-lg shadow-lg px-4 py-3 border ${
            t.kind === "error" ? "bg-red-900 border-red-600" : "bg-slate-700 border-green-500"
          }`}
        >
          {t.message}
        </button>
      ))}
    </div>
  );
}
