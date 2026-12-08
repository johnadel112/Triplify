"use client";
import { useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
type TravelMode = "flights" | "hotels";
function subscribe(callback: () => void) {
  window.addEventListener("hashchange", callback);
  return () => window.removeEventListener("hashchange", callback);
}
let lastMode: TravelMode = "flights";
function getMode(): TravelMode {
  if (window.location.hash === "#hotels") lastMode = "hotels";
  else if (window.location.hash === "#flights") lastMode = "flights";
  return lastMode;
}
function selectMode(mode: TravelMode) {
  window.history.replaceState(window.history.state, "", `#${mode}`);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}
export function SearchEntry({
  flightHref,
  hotelHref,
  flightContent,
  hotelContent,
}: {
  flightHref?: string;
  hotelHref?: string;
  flightContent?: ReactNode;
  hotelContent?: ReactNode;
}) {
  const [mode, setMode] = useState<"flights" | "hotels">("flights");
  const href = mode === "flights" ? flightHref : hotelHref ?? "/hotels";
  const mode = useSyncExternalStore(
    subscribe,
    getMode,
    () => "flights" as const,
  );
  const href = mode === "flights" ? flightHref : hotelHref;
  const content = mode === "flights" ? flightContent : hotelContent;
  return (
    <section className="search-entry" aria-label="Plan your journey">
      <div className="search-panel-top">
        <div className="search-tabs" role="tablist" aria-label="Travel type">
          {(["flights", "hotels"] as const).map((value) => (
            <button
              key={value}
              id={value}
              role="tab"
              aria-selected={mode === value}
              aria-controls="travel-search-panel"
              tabIndex={mode === value ? 0 : -1}
              onClick={() => selectMode(value)}
              onKeyDown={(event) => {
                if (
                  !["ArrowLeft", "ArrowRight", "Home", "End"].includes(
                    event.key,
                  )
                )
                  return;
                event.preventDefault();
                const next =
                  event.key === "Home"
                    ? "flights"
                    : event.key === "End"
                      ? "hotels"
                      : mode === "flights"
                        ? "hotels"
                        : "flights";
                selectMode(next);
                document.getElementById(next)?.focus();
              }}
            >
              {value === "flights" ? "Flights" : "Hotels"}
            </button>
          ))}
        </div>
        <span className="search-kicker">YOUR JOURNEY STARTS HERE</span>
      </div>
      <div
        className="search-body"
        id="travel-search-panel"
        role="tabpanel"
        aria-labelledby={mode}
        tabIndex={0}
      >
        {content ?? (
          <>
            <div>
              <h2>
                {mode === "flights"
                  ? "A new perspective is closer than you think."
                  : "Somewhere that feels like your kind of place."}
              </h2>
              <p>
                {href
                  ? "Choose your destination and travel dates in search."
                  : `${mode === "flights" ? "Flight" : "Hotel"} search is coming soon. In the meantime, discover places worth the journey.`}
              </p>
            </div>
            {href ? (
              <Link href={href} className="button">
                {mode === "flights" ? "Search flights" : "Find stays"}
              </Link>
            ) : (
              <a href="#destinations" className="button">
                Explore destinations
              </a>
            )}
          </>
        )}
      </div>
    </section>
  );
}
