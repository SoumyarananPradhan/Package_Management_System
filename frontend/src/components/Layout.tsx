import { Link, NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../auth/useAuth";
import ColdStartNotice from "./ColdStartNotice";

const navClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-md px-3 py-2 text-sm font-medium ${
    isActive
      ? "bg-slate-900 text-white"
      : "text-slate-700 hover:bg-slate-100"
  }`;

export default function Layout() {
  const { user, logout } = useAuth();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-950">
      <ColdStartNotice />
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
          <Link className="text-base font-semibold" to="/track">
            Courier Tracker
          </Link>
          <nav aria-label="Primary" className="flex items-center gap-1">
            <NavLink className={navClass} to="/track">
              Track
            </NavLink>
            {user ? (
              <>
                {(user.role === "CUSTOMER" || user.role === "OPS") && (
                  <NavLink className={navClass} to="/app/shipments">
                    Shipments
                  </NavLink>
                )}
                {user.role === "AGENT" && <NavLink className={navClass} to="/app/tasks">My tasks</NavLink>}
                {user.role === "OPS" && <NavLink className={navClass} to="/app/ops">Operations</NavLink>}
                <button
                  type="button"
                  className="ml-1 rounded-md px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
                  onClick={() => void logout()}
                >
                  Log out
                </button>
              </>
            ) : (
              <>
                <NavLink className={navClass} to="/login">
                  Log in
                </NavLink>
                <NavLink className={navClass} to="/register">
                  Register
                </NavLink>
              </>
            )}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <Outlet />
      </main>
    </div>
  );
}
