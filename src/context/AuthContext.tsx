import { createContext, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { auth, listActivities } from "../api/client";
import type { Activity, User } from "../api/client";
import { queryClient } from "../api/queryClient";

export type { Activity };

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  activities: Activity[];
  // Set when the activity list couldn't be loaded; routes and navbar depend
  // on it, so the app shows this instead of an empty shell.
  activitiesError: string | null;
  refreshActivities: () => Promise<void>;
  signOut: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [activitiesError, setActivitiesError] = useState<string | null>(null);

  async function fetchActivities() {
    try {
      setActivities(await listActivities());
      setActivitiesError(null);
    } catch (err) {
      console.error("Error fetching activities:", err);
      setActivitiesError(err instanceof Error ? err.message : "Failed to load activities.");
    }
  }

  useEffect(() => {
    let cancelled = false;
    // Routes are registered from the activity list, so wait for it before
    // leaving the loading state; otherwise a refresh on /running 404s briefly.
    auth.restore().then(async (restored) => {
      if (cancelled) return;
      setUser(restored);
      if (restored) await fetchActivities();
      if (!cancelled) setLoading(false);
    });

    const unsubscribe = auth.onChange((next) => {
      // Cached logs/locations belong to whoever was signed in before.
      queryClient.clear();
      setUser(next);
      if (next) {
        fetchActivities();
      } else {
        setActivities([]);
        setActivitiesError(null);
      }
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, loading, activities, activitiesError, refreshActivities: fetchActivities, signOut: auth.signOut }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

// The caller's own activity id for a slug. Each user has their own activity
// rows, so ids can't be constants. Pages and cards only render for activities
// in the list, so "" is just a safe fallback.
export function useActivityId(slug: string): string {
  return useAuth().activities.find((a) => a.slug === slug)?.id ?? "";
}
