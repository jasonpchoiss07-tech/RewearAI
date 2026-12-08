import { NavLink } from "react-router-dom";
import { BarChart3, Camera, Home, LogIn, Trophy, User } from "lucide-react";
import { useAuth } from "../context/AuthContext";

export default function MobileBottomNav() {
  const { user } = useAuth();

  const items = [
    { to: "/", label: "Home", Icon: Home, end: true },
    { to: "/scan", label: "Scan", Icon: Camera, end: false },
    { to: "/statistics", label: "Stats", Icon: BarChart3, end: false },
    { to: "/leaderboard", label: "Rank", Icon: Trophy, end: false },
    user
      ? { to: "/profile", label: "Profile", Icon: User, end: false }
      : { to: "/login", label: "Log In", Icon: LogIn, end: false },
  ];

  return (
    <nav
      aria-label="Mobile quick navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-charcoal/10 bg-white/95 backdrop-blur-md pb-safe md:hidden"
    >
      <ul className="grid grid-cols-5">
        {items.map(({ to, label, Icon, end }) => (
          <li key={to}>
            <NavLink
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-medium transition-colors ${
                  isActive
                    ? "font-semibold text-forest"
                    : "text-muted hover:text-charcoal"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={`flex h-7 w-11 items-center justify-center rounded-full transition-colors ${
                      isActive ? "bg-forest/15 text-forest" : ""
                    }`}
                  >
                    <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                  </span>
                  <span className="truncate">{label}</span>
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
