import Link from "next/link";
import {
  ArrowUpRight,
  Bell,
  BedDouble,
  Compass,
  LogIn,
  MessagesSquare,
  Plane,
  Route,
  ShieldCheck,
  Ticket,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { BackToTop } from "./back-to-top";
import { BrandMark } from "./brand-mark";
import { HomeSectionLink } from "./home-section-link";

/* The Discover links are the stops on a flight path: a small plane glides
   along the dashed route to whichever stop is hovered or focused (pure CSS,
   see .footer-route in globals.css). Each icon has its own small motion. */
const STOPS: {
  label: string;
  note: string;
  icon: LucideIcon;
  anim: string;
  section?: "destinations" | "flights" | "hotels";
  href?: string;
}[] = [
  { label: "Destinations", note: "Places worth the journey", icon: Compass, anim: "spin", section: "destinations" },
  { label: "Flights", note: "Every route starts here", icon: Plane, anim: "takeoff", section: "flights" },
  { label: "Hotels", note: "Somewhere to land", icon: BedDouble, anim: "settle", section: "hotels" },
  { label: "Itineraries", note: "Trips shared by travellers", icon: Route, anim: "draw", href: "/itineraries" },
];

const ACCOUNT: { label: string; href: string; icon: LucideIcon; anim: string }[] = [
  { label: "Your account", href: "/account", icon: UserRound, anim: "bob" },
  { label: "Bookings", href: "/bookings", icon: Ticket, anim: "tilt" },
  { label: "Notifications", href: "/notifications", icon: Bell, anim: "ring" },
  { label: "Security", href: "/account/security", icon: ShieldCheck, anim: "pulse" },
  { label: "Community", href: "/blog", icon: MessagesSquare, anim: "bob" },
  { label: "Sign in", href: "/login", icon: LogIn, anim: "nudge" },
];

function StopBody({ stop }: { stop: (typeof STOPS)[number] }) {
  const Icon = stop.icon;
  return (
    <>
      <span className="footer-stop-icon" data-anim={stop.anim} aria-hidden="true">
        <Icon size={22} strokeWidth={1.6} />
      </span>
      <span className="footer-stop-label">{stop.label}</span>
      <span className="footer-stop-note">{stop.note}</span>
    </>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="footer-lead">
          <div>
            <p className="footer-kicker">Where to next?</p>
            <h2 className="footer-title">The world, one considered trip at a time.</h2>
          </div>
          <HomeSectionLink section="destinations">
            <span className="footer-cta">
              Explore destinations
              <ArrowUpRight size={18} strokeWidth={1.75} aria-hidden="true" />
            </span>
          </HomeSectionLink>
        </div>

        <nav className="footer-route" aria-label="Footer discovery">
          <span className="footer-route-line" aria-hidden="true" />
          <span className="footer-route-plane" aria-hidden="true">
            <Plane size={16} strokeWidth={1.75} />
          </span>
          <ol>
            {STOPS.map((stop) => (
              <li key={stop.label} className="footer-stop">
                {stop.section ? (
                  <HomeSectionLink section={stop.section}>
                    <StopBody stop={stop} />
                  </HomeSectionLink>
                ) : (
                  <Link href={stop.href!}>
                    <StopBody stop={stop} />
                  </Link>
                )}
              </li>
            ))}
          </ol>
        </nav>

        <div className="footer-main">
          <div className="footer-brand">
            <Link className="brand" href="/">
              <BrandMark />
              TRIPLIFY
            </Link>
            <p>A more considered way to travel.</p>
          </div>
          <nav className="footer-account" aria-label="Footer account">
            <h2>Your Triplify</h2>
            <ul>
              {ACCOUNT.map(({ label, href, icon: Icon, anim }) => (
                <li key={href}>
                  <Link href={href} className="footer-chip">
                    <span className="footer-chip-icon" data-anim={anim} aria-hidden="true">
                      <Icon size={16} strokeWidth={1.75} />
                    </span>
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <BackToTop />
        </div>

        <div className="footer-bottom">
          <small>© Triplify. The art of going further.</small>
          <small>
            Destination photography is travel inspiration, not a booking offer.
          </small>
        </div>
      </div>
    </footer>
  );
}
