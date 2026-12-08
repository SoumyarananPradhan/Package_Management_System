import { Suspense } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { BRAND_NAME } from "../brand";
import { useAuth } from "../auth/useAuth";
import ColdStartNotice from "./ColdStartNotice";
import { LoadingState } from "./States";

const navClass = ({ isActive }: { isActive: boolean }) =>
  `site-nav__link ${isActive ? "is-active" : ""}`;

export default function Layout() {
  const { user, logout } = useAuth();
  const isLandingPage = useLocation().pathname === "/";

  return (
    <div className="app-shell min-h-screen">
      <ColdStartNotice />
      {!isLandingPage && (
        <header className="site-header border-b">
          <div className="site-header__inner mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
            <Link className="site-brand text-base font-semibold" to="/">
              {BRAND_NAME}
            </Link>
            <nav aria-label="Primary" className="site-nav flex items-center gap-1">
              <NavLink className={navClass} to="/track">
                Track
              </NavLink>
              {user ? (
                <>
                  {(user.role === "CUSTOMER" || user.role === "OPS" || user.role === "OWNER") && (
                    <NavLink className={navClass} to="/app/shipments">
                      Shipments
                    </NavLink>
                  )}
                  {user.role === "AGENT" && <NavLink className={navClass} to="/app/tasks">My tasks</NavLink>}
                  {(user.role === "OPS" || user.role === "OWNER") && <NavLink className={navClass} to="/app/ops">Operations</NavLink>}
                  {user.role === "OWNER" && <NavLink className={navClass} to="/app/audit">Audit log</NavLink>}
                  <button
                    type="button"
                    className="site-nav__link site-header__logout ml-1 rounded-md px-3 py-2 text-sm font-medium"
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
      )}
      <main className="app-main mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <Suspense fallback={<LoadingState label="Loading page" />}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  );
}
