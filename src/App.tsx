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

import Weight from "./pages/activities/weight/Weight";
import Lifting from "./pages/activities/lifting/Lifting";
import Hiking from "./pages/activities/hiking/Hiking";
import Surfing from "./pages/activities/surfing/Surfing.tsx";
import Running from "./pages/activities/running/Running";
import Snorkeling from "./pages/activities/snorkeling/Snorkeling";
import Skiing from "./pages/activities/skiing/Skiing";
import Golfing from "./pages/activities/golfing/Golfing"
import Basketball from "./pages/activities/basketball/Basketball";
import Volleyball from "./pages/activities/volleyball/Volleyball";
import Tennis from "./pages/activities/tennis/Tennis";

const activityComponents: Record<string, React.FC> = {
  weight: Weight,
  lifting: Lifting,
  running: Running,
  golfing: Golfing,
  hiking: Hiking,
  surfing: Surfing,
  skiing: Skiing,
  snorkeling: Snorkeling,
  basketball: Basketball,
  volleyball: Volleyball,
  tennis: Tennis,
};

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
                  path="/settings"
                  element={
                    <ProtectedRoute>
                      <Settings />
                    </ProtectedRoute>
                  }
                />
                {activities.map((activity) => {
                  const Component = activityComponents[activity.slug];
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
