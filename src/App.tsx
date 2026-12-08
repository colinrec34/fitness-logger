import { BrowserRouter as Router, Routes, Route } from "react-router-dom";
import "leaflet/dist/leaflet.css";

import { useAuth } from "./context/AuthContext";

import Navbar from "./components/Navbar";
import ParticlesBackground from "./components/ParticlesBackground";
import ProtectedRoute from "./components/ProtectedRoute";
import ErrorBoundary from "./components/ErrorBoundary";

import Login from "./pages/Login";
import Home from "./pages/Home";
import Settings from "./pages/Settings";
import NotFound from "./pages/NotFound";

import Toaster from "./components/Toaster";
import Trends from "./pages/Trends";
import { activityPages } from "./pages/activities/registry";

export default function App() {
  const { user, activities, activitiesError, refreshActivities, loading } = useAuth();

  if (loading) {
    return <div className="text-white p-4">Loading...</div>;
  }

  if (user && activitiesError && activities.length === 0) {
    return (
      <div className="text-white p-4">
        <p className="text-red-400 mb-3">Couldn't load your activities: {activitiesError}</p>
        <button
          type="button"
          onClick={() => refreshActivities()}
          className="bg-blue-600 px-4 py-2 rounded hover:bg-blue-700"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen bg-[#0f172a] text-white overflow-hidden">
      <ParticlesBackground />
      <Toaster />
      <Router>
        <ErrorBoundary>
          <div className="relative z-10 flex flex-col min-h-screen">
            <Navbar />
            <main className="flex-grow p-4 w-full">
              <Routes>
                <Route path="/login" element={<Login />} />
                <Route
                  path="/"
                  element={
                    <ProtectedRoute>
                      <Home />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/trends"
                  element={
                    <ProtectedRoute>
                      <Trends />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/settings"
                  element={
                    <ProtectedRoute>
                      <Settings />
                    </ProtectedRoute>
                  }
                />
                {activities.map((activity) => {
                  const Component = activityPages[activity.slug];
                  if (!Component) return null;
                  return (
                    <Route
                      key={activity.slug}
                      path={`/${activity.slug}`}
                      element={
                        <ProtectedRoute>
                          <Component />
                        </ProtectedRoute>
                      }
                    />
                  );
                })}
                <Route path="*" element={<NotFound />} />
              </Routes>
            </main>
          </div>
        </ErrorBoundary>
      </Router>
    </div>
  );
}
