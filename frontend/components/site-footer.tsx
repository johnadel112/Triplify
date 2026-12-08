import { HomeSectionLink } from "./home-section-link";
import Link from "next/link";
export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="footer-main">
          <div className="footer-brand">
            <Link className="brand" href="/">
              TRIPLIFY
              <span className="brand-rule" aria-hidden="true" />
            </Link>
            <p>A more considered way to travel.</p>
          </div>
          <nav aria-label="Footer discovery">
            <h2>Discover</h2>
            <HomeSectionLink section="destinations">
              Destinations
            </HomeSectionLink>
            <HomeSectionLink section="flights">Flights</HomeSectionLink>
            <HomeSectionLink section="hotels">Hotels</HomeSectionLink>
          </nav>
          <nav aria-label="Footer account">
            <h2>Your Triplify</h2>
            <Link href="/account">Your account</Link>
            <Link href="/account/security">Account security</Link>
            <Link href="/login">Sign in</Link>
          </nav>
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
