# Frontend for the bonus features

The backend implements these features ([backend/docs/BONUS.md](../backend/docs/BONUS.md)).
This page describes the Next.js screens that use them, which files hold them, and how they
are tested. The server is the authority for every rule: the screens repeat the rules only
to give earlier feedback, and they show the server's error messages as returned.

All requests go through `apiRequest` / `apiBlob` in `frontend/lib/api.ts`. Paths are
relative (`/api/...` via the Next proxy), so the same build works locally and on Vercel.

| Feature | Who | Where | Endpoints |
|---|---|---|---|
| Email verification (ACC-02) | Anyone with a link; signed-in users | `/verify-email`, status badge and resend on `/account` | `POST /auth/verify-email`, `POST /auth/request-verification` |
| Password recovery (ACC-07) | Signed out | "Forgot password?" on `/login`, `/forgot-password`, `/reset-password` | `POST /auth/forgot-password`, `POST /auth/reset-password` |
| Email notifications | Signed-in users | `/account/settings` | `PATCH /auth/email-notifications` |
| Change flight (FLT-27) | Traveler | `/bookings/flight/:id` → "Change flight" | `PATCH /flight-bookings/:id/change` |
| Seat maps (FLT-28) | Airline moderator | `/dashboard/airline/flights/:id` → "Seat maps" | `PUT /flights/:id/seat-map` |
| Review replies (HTL-26) | Hotel moderator | `/dashboard/hotel/reviews` | `PUT`/`DELETE /reviews/:id/reply` |
| Attached bookings (ITN-27) | Itinerary owner | `/account/itineraries/:id` → "Attached bookings" | `GET`/`POST /itineraries/:id/bookings`, `DELETE /itineraries/:id/bookings/:attachmentId` |
| PDF export (ITN-28) | Itinerary owner | `/account/itineraries/:id` → "Download PDF" | `GET /itineraries/:id/export.pdf` |
| Story itinerary (BLG-13) | Author (traveler) | Blog editor → "Linked itinerary"; card on `/blog/:id` | `PUT`/`DELETE /blog/posts/:id/itinerary` |
| Favourites | Traveler | Heart on hotel, flight, public itinerary and story pages; `/account/favourites` | `POST`/`GET /favourites`, `DELETE /favourites/:id` |
| Analytics | Admin | `/admin/analytics` | `GET /admin/analytics` |

## Notes by feature

**Emailed links.** The token arrives in the URL fragment (`#token=…`), which never reaches
a server. `components/fragment-token.tsx` reads it in the browser, removes it from the
address bar and history, and hands it to the page, which sends it in the request body. A
link opened in a tab that is already on the page also works. Request endpoints answer
generically so they do not reveal whether an account exists; they are limited to five
requests a minute, and the screens explain a 429.

**Change flight.** The dialog searches one date per leg and labels every result:
"Same fare", or why it cannot be used (different route, airline or fare, not enough
seats, departs before the outbound arrives). Only same-fare flights can be chosen,
because the backend requires the new leg total to equal the old one exactly. After a
change, the seat dialog opens, because seat choices are cleared.

**Seat maps.** Each cabin needs one label per seat (for example `12C`), and no label may
appear in two cabins. The editor generates labels from a first row and seat letters,
starting after rows other cabins use, and checks these rules as you type. Maps lock once
the flight has any held or confirmed booking.

**Attached bookings and PDF.** Only confirmed bookings can be attached. Attachments are
fetched only inside the private editor and never on `/itineraries/:id`. The PDF is
fetched as a Blob, so expired sessions refresh as usual, and is saved as
`itinerary-<id>.pdf`.

**Favourites.** There is no "is this saved?" endpoint, so the heart pages through
`GET /favourites` (newest first) to find the item. Items that are no longer public come
back with `target: null` and are listed as "No longer available", with a Remove button.
Signed-out visitors see "Sign in to save"; moderators and admins see no heart.

**Analytics.** The stat tiles show all-time totals. Booking statuses and favourites are
bar lists with hover and keyboard tooltips. Revenue is a table with one row per currency.
Amounts in different currencies are never added together.

## Code

- Helpers, each with vitest tests: `lib/email-auth.ts`, `lib/flight-change.ts`,
  `lib/seat-map-editor.ts`, `lib/review-replies.ts`, `lib/itinerary-bookings.ts`,
  `lib/blog-itinerary.ts`, `lib/favourites.ts`, `lib/analytics.ts`.
- Components: `fragment-token`, `resend-verification`, `email-preferences`,
  `change-flight-dialog`, `booking-seats-dialog`, `seat-map-editor`, `itinerary-bookings`,
  `blog/itinerary-link`, `favourite-button`.

## Tests

- `npm test` runs the vitest unit tests.
- `npx playwright test tests/bonus-features.spec.ts` runs the browser flows against a
  disposable in-memory backend (`tests/backend-server.cjs`). The seed adds the accounts
  these flows need: `airline-mod@`, `hotel-mod@` and `bonus-traveler@example.test`.
  Their password, `Disposable12345`, works only in that disposable database.
  Build the backend first (`npm run build` in `backend/`).
