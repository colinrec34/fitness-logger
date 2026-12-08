import { useEffect, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `transition shrink-0 whitespace-nowrap ${isActive ? "font-bold text-yellow-400" : "hover:text-yellow-300"}`;
// Full-width rows with a comfortable tap target, for the phone menu.
const menuLinkClass = ({ isActive }: { isActive: boolean }) =>
  `block px-4 py-3 border-t border-slate-800 ${isActive ? "font-bold text-yellow-400" : "hover:bg-slate-800"}`;

// A row of links on wide screens; below `md` they fold into a menu, since a
// phone can't fit one link per activity.
export default function Navbar() {
  const { user, activities, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();

  // Following a link closes the menu.
  useEffect(() => setOpen(false), [pathname]);

  const links = [
    { to: "/", label: "Dashboard" },
    ...(user ? [{ to: "/trends", label: "Trends" }] : []),
    ...activities
      .filter((a) => a.is_active)
      .sort((a, b) => a.placement_row - b.placement_row || a.placement_col - b.placement_col)
      .map((a) => ({ to: `/${a.slug}`, label: a.display_name })),
  ];
  const current = [...links, { to: "/settings", label: "Settings" }].find((l) => l.to === pathname)?.label ?? "Fitness Logger";

  return (
    <nav className="bg-slate-900 text-white shadow relative z-20">
      <div className="p-4 flex items-center justify-between gap-4">
        {/* Wide screens: every link in a row. */}
        <div className="hidden md:flex gap-4 overflow-x-auto scroll-hide min-w-0 flex-nowrap">
          {links.map((l) => (
            <NavLink key={l.to} to={l.to} end className={linkClass}>
              {l.label}
            </NavLink>
          ))}
        </div>
        {/* Phones: the current page's name and a menu button. */}
        <div className="md:hidden font-bold text-yellow-400 truncate">{current}</div>

        <div className="flex items-center gap-4 shrink-0">
          {user && (
            <NavLink to="/settings" className={(s) => `hidden md:inline ${linkClass(s)}`} aria-label="Settings">
              ⚙️
            </NavLink>
          )}
          {user && <span className="hidden lg:inline text-sm text-slate-300">Signed in as {user.email}</span>}
          {user && (
            <button onClick={signOut} className="hidden md:inline bg-yellow-400 text-black px-3 py-1 rounded hover:bg-yellow-300 text-sm shrink-0">
              Logout
            </button>
          )}
          {user && (
            <button
              type="button"
              onClick={() => setOpen((o) => !o)}
              aria-expanded={open}
              aria-controls="nav-menu"
              className="md:hidden bg-slate-800 hover:bg-slate-700 rounded px-3 py-2 text-sm"
            >
              {open ? "Close" : "Menu"}
            </button>
          )}
        </div>
      </div>

      {open && (
        <div id="nav-menu" className="md:hidden absolute inset-x-0 top-full bg-slate-900 shadow-lg max-h-[75vh] overflow-y-auto">
          {links.map((l) => (
            <NavLink key={l.to} to={l.to} end className={menuLinkClass}>
              {l.label}
            </NavLink>
          ))}
          <NavLink to="/settings" className={menuLinkClass}>
            ⚙️ Settings
          </NavLink>
          <div className="px-4 py-3 border-t border-slate-800 flex items-center justify-between gap-3">
            <span className="text-sm text-slate-300 truncate">{user?.email}</span>
            <button onClick={signOut} className="bg-yellow-400 text-black px-3 py-1 rounded hover:bg-yellow-300 text-sm shrink-0">
              Logout
            </button>
          </div>
        </div>
      )}
    </nav>
  );
}
