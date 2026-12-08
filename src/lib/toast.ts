// Minimal toast store: call toast.success/error from anywhere; <Toaster />
// (mounted once in App) renders them.

export interface ToastItem {
  id: number;
  kind: "success" | "error";
  message: string;
}

type Listener = (items: ToastItem[]) => void;

let items: ToastItem[] = [];
let nextId = 1;
const listeners = new Set<Listener>();

function emit() {
  listeners.forEach((cb) => cb(items));
}

function push(kind: ToastItem["kind"], message: string) {
  const id = nextId++;
  items = [...items, { id, kind, message }];
  emit();
  // Errors stay up longer; they usually need reading.
  setTimeout(() => dismissToast(id), kind === "error" ? 7000 : 3000);
}

export function dismissToast(id: number) {
  items = items.filter((t) => t.id !== id);
  emit();
}

export function subscribeToasts(cb: Listener): () => void {
  listeners.add(cb);
  cb(items);
  return () => {
    listeners.delete(cb);
  };
}

export const toast = {
  success: (message: string) => push("success", message),
  error: (message: string) => push("error", message),
};

export function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}
