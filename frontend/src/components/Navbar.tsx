import { useEffect, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { LogOut, Menu, Recycle, User, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";

const navItems = [
  { to: "/", label: "Home", end: true },
  { to: "/scan", label: "Scan Clothes", end: false },
  { to: "/statistics", label: "Statistics", end: false },
  { to: "/leaderboard", label: "Leaderboard", end: false },
];

const secondaryMobileItems = [
  { to: "/submissions", label: "Submissions", authOnly: true },
  { to: "/analyze", label: "Quick Analyze", authOnly: false },
  { to: "/about", label: "About ReWear AI", authOnly: false },
];

export default function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const { user, profile, signOut } = useAuth();

  // Close mobile drawer whenever route changes
  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  // Close mobile drawer on Escape
  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `text-sm font-medium transition-colors ${
      isActive ? "text-forest font-semibold" : "text-charcoal/75 hover:text-forest"
    }`;

  const displayName = profile?.username || user?.email?.split("@")[0] || "Account";

  const handleLogout = async () => {
    setMobileOpen(false);
    await signOut();
    navigate("/", { replace: true });
  };

  return (
    <header className="sticky top-0 z-40 border-b border-charcoal/10 bg-offwhite/90 backdrop-blur">
      <div className="section flex h-14 items-center justify-between sm:h-16">
        <Link
          to="/"
          className="flex items-center gap-2 text-forest sm:gap-2.5"
          onClick={() => setMobileOpen(false)}
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-forest text-offwhite sm:h-9 sm:w-9">
            <Recycle className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
          </span>
          <span className="font-heading text-base font-bold tracking-tight text-charcoal sm:text-lg">
            ReWear <span className="text-forest">AI</span>
          </span>
        </Link>

        {/* Desktop navigation */}
        <nav aria-label="Main navigation" className="hidden items-center gap-6 md:flex">
          {navItems.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={linkClass}>
              {item.label}
            </NavLink>
          ))}

          {user ? (
            <div className="flex items-center gap-2.5 border-l border-charcoal/10 pl-4">
              <Link
                to="/profile"
                className="inline-flex items-center gap-2 rounded-full border border-charcoal/15 bg-white px-3.5 py-1.5 text-xs font-semibold text-charcoal transition hover:border-forest hover:text-forest"
              >
                {profile?.avatar_url ? (
                  <img
                    src={profile.avatar_url}
                    alt={displayName}
                    className="h-5 w-5 rounded-full object-cover"
                  />
                ) : (
                  <User className="h-3.5 w-3.5 text-forest" aria-hidden="true" />
                )}
                <span className="max-w-[110px] truncate">{displayName}</span>
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                title="Log out"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full text-muted transition hover:bg-charcoal/5 hover:text-charcoal"
                aria-label="Log out"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2.5 border-l border-charcoal/10 pl-4">
              <Link to="/login" className="text-sm font-medium text-charcoal/80 hover:text-forest">
                Log In
              </Link>
              <Link to="/register" className="btn-primary min-h-0 px-5 py-2 text-sm">
                Sign Up
              </Link>
            </div>
          )}
        </nav>

        {/* Mobile right controls */}
        <div className="flex items-center gap-2 md:hidden">
          {user && (
            <Link
              to="/profile"
              onClick={() => setMobileOpen(false)}
              aria-label={`Profile (${displayName})`}
              className="inline-flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border border-charcoal/15 bg-white text-forest"
            >
              {profile?.avatar_url ? (
                <img
                  src={profile.avatar_url}
                  alt={displayName}
                  className="h-full w-full object-cover"
                />
              ) : (
                <User className="h-4 w-4" aria-hidden="true" />
              )}
            </Link>
          )}
          <button
            type="button"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-charcoal hover:bg-charcoal/5"
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((prev) => !prev)}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile navigation drawer */}
      {mobileOpen && (
        <>
          <div
            aria-hidden="true"
            onClick={() => setMobileOpen(false)}
            className="fixed inset-0 top-14 z-30 bg-charcoal/30 backdrop-blur-[1px] md:hidden"
          />
          <nav
            aria-label="Mobile navigation"
            className="relative z-40 max-h-[calc(100dvh-3.5rem)] overflow-y-auto border-t border-charcoal/10 bg-offwhite px-4 pb-6 pt-3 shadow-soft md:hidden"
          >
            <div className="flex flex-col gap-1.5">
              {navItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `flex min-h-[44px] items-center rounded-xl px-3.5 py-2.5 text-sm font-medium ${
                      isActive
                        ? "bg-forest/10 font-semibold text-forest"
                        : "text-charcoal/85 hover:bg-charcoal/5"
                    }`
                  }
                  onClick={() => setMobileOpen(false)}
                >
                  {item.label}
                </NavLink>
              ))}

              <div className="my-1 border-t border-charcoal/10 pt-2">
                <p className="px-3.5 pb-1 font-heading text-[11px] font-semibold uppercase tracking-wider text-muted">
                  More
                </p>
                {secondaryMobileItems
                  .filter((item) => !item.authOnly || Boolean(user))
                  .map((item) => (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      className={({ isActive }) =>
                        `flex min-h-[42px] items-center rounded-xl px-3.5 py-2 text-sm font-medium ${
                          isActive
                            ? "bg-forest/10 font-semibold text-forest"
                            : "text-charcoal/80 hover:bg-charcoal/5"
                        }`
                      }
                      onClick={() => setMobileOpen(false)}
                    >
                      {item.label}
                    </NavLink>
                  ))}
              </div>

              <div className="mt-2 border-t border-charcoal/10 pt-3">
                {user ? (
                  <div className="flex flex-col gap-2">
                    <Link
                      to="/profile"
                      className="btn-primary w-full py-2.5 text-sm"
                      onClick={() => setMobileOpen(false)}
                    >
                      <User className="h-4 w-4" aria-hidden="true" />
                      <span className="truncate">Profile (@{displayName})</span>
                    </Link>
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="btn-secondary w-full py-2.5 text-sm"
                    >
                      <LogOut className="h-4 w-4" aria-hidden="true" />
                      Log Out
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <Link
                      to="/login"
                      className="btn-secondary w-full py-2.5 text-sm"
                      onClick={() => setMobileOpen(false)}
                    >
                      Log In
                    </Link>
                    <Link
                      to="/register"
                      className="btn-primary w-full py-2.5 text-sm"
                      onClick={() => setMobileOpen(false)}
                    >
                      Sign Up
                    </Link>
                  </div>
                )}
              </div>
            </div>
          </nav>
        </>
      )}
    </header>
  );
}
