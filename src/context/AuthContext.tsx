import { createContext, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";
import type { User } from "../api/supabaseClient";
import { supabase } from "../api/supabaseClient";

export interface Activity {
  id: string;
  slug: string;
  display_name: string;
  placement_row: number;
  placement_col: number;
  is_active: boolean;
  settings?: Record<string, unknown> | null;
}

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  activities: Activity[];
  // Set when the activity list couldn't be loaded; routes and navbar depend
  // on it, so the app shows this instead of an empty shell.
  activitiesError: string | null;
  refreshActivities: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [activitiesError, setActivitiesError] = useState<string | null>(null);

  async function fetchActivities() {
    const { data, error } = await supabase.from("activities").select("*");
    if (error) {
      console.error("Error fetching activities:", error);
      setActivitiesError(error.message || "Failed to load activities.");
      return;
    }
    setActivitiesError(null);
    setActivities(data || []);
  }

  useEffect(() => {
    // Routes are registered from the activity list, so wait for it before
    // leaving the loading state; otherwise a refresh on /running 404s briefly.
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      setUser(session?.user ?? null);
      if (session) await fetchActivities();
      setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      if (session) {
        fetchActivities();
      } else {
        setActivities([]);
        setActivitiesError(null);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  async function signOut() {
    await supabase.auth.signOut();
  }

  return (
    <AuthContext.Provider
      value={{ user, loading, activities, activitiesError, refreshActivities: fetchActivities, signOut }}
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
