import { Link } from "react-router-dom";
import { Recycle } from "lucide-react";

export default function Footer() {
  return (
    <footer className="mt-auto border-t border-charcoal/10 bg-white pb-20 md:pb-0">
      <div className="section py-8 sm:py-10">
        <div className="grid gap-7 md:grid-cols-3 md:gap-8">
          <div>
            <Link to="/" className="inline-flex items-center gap-2.5 text-forest">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-forest text-offwhite">
                <Recycle className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="font-heading text-base font-bold text-charcoal">
                ReWear <span className="text-forest">AI</span>
              </span>
            </Link>
            <p className="mt-3 max-w-xs text-sm leading-relaxed text-muted">
              Give Your Clothes a Second Chance. AI-assisted clothing condition
              classification for responsible donation, repair, and recycling.
            </p>
          </div>

          <div>
            <h2 className="font-heading text-sm font-semibold text-charcoal">
              Navigation
            </h2>
            <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm text-muted md:block md:space-y-2">
              <li>
                <Link to="/" className="hover:text-forest">
                  Home
                </Link>
              </li>
              <li>
                <Link to="/scan" className="hover:text-forest">
                  Scan Clothes
                </Link>
              </li>
              <li>
                <Link to="/statistics" className="hover:text-forest">
                  Statistics &amp; Points
                </Link>
              </li>
              <li>
                <Link to="/leaderboard" className="hover:text-forest">
                  Global Leaderboard
                </Link>
              </li>
              <li>
                <Link to="/pickup-information" className="hover:text-forest">
                  Pickup Information
                </Link>
              </li>
              <li>
                <Link to="/analyze" className="hover:text-forest">
                  Analyze Clothing
                </Link>
              </li>
              <li>
                <Link to="/about" className="hover:text-forest">
                  About ReWear AI
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h2 className="font-heading text-sm font-semibold text-charcoal">
              MVP Transparency Notice
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              Every clothing item submitted is accepted for assessment regardless
              of condition. Contact details entered in this MVP stay in temporary
              browser session state only and do not schedule an automatic pickup.
            </p>
          </div>
        </div>

        <div className="mt-8 flex flex-col items-start justify-between gap-2 border-t border-charcoal/10 pt-6 text-xs text-muted sm:flex-row sm:items-center">
          <p>&copy; {new Date().getFullYear()} ReWear AI. Built for circular clothing stewardship.</p>
          <p>Donate &middot; Repair &middot; Recycle</p>
        </div>
      </div>
    </footer>
  );
}
