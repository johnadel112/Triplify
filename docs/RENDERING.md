# Frontend rendering strategy

Triplify's frontend is a Next.js 16 App Router app (`frontend/`). Each route picks
the cheapest rendering mode that still shows correct data to the right person.
Next.js reports the result in the `npm run build` route table: `○` is static,
`●` is ISR (pre-rendered, then regenerated in the background), and `ƒ` is dynamic
(rendered on every request).

## Rules

1. **Public, shared content uses ISR.** Everyone sees the same page, so the server
   renders it once and serves it from cache. `export const revalidate = N` sets how
   stale it can get. `generateStaticParams()` returns `[]`, so nothing is built
   ahead of time: each page is rendered on its first visit and then cached.
2. **Data for detail pages is fetched on the server.** The page is a server
   component that calls the API through `lib/public-server.ts` or
   `lib/blog-server.ts`, so the HTML arrives complete and search engines see it.
   Only the parts that need the browser (favourite heart, clone form, booking
   controls, reviews pagination, report buttons) are client components.
3. **Anything personal or driven by the query string is dynamic.** Signed-in pages
   read cookies, and search pages read `searchParams`; caching either would show one
   person's data to another, or a stale result. A server `layout.tsx` with
   `export const dynamic = "force-dynamic"` makes this explicit for client pages.
   A `"use client"` page cannot set it.
4. **Metadata comes from the same request as the page.** `generateMetadata` and the
   page share a React `cache()`d loader, so the API is called once per render.

## Pages

| Route | Mode | Revalidate | Why |
|---|---|---|---|
| `/` | Static `○` | — | Marketing content with no data. |
| `/blog` | Dynamic `ƒ` | — | Search, filters and paging come from the query string. |
| `/blog/[id]` | ISR `●` | 60 s | A published post is public and identical for all readers. Likes, comments and reports load in the browser. |
| `/blog/authors/[id]` and `/blog/authors/[id]/page/[page]` | ISR `●` | 60 s | Public author profile. Paging is in the path rather than `?page=`, because reading `searchParams` would force dynamic rendering. |
| `/itineraries` | Dynamic `ƒ` | — | Public itinerary search driven by the query string. |
| `/itineraries/[id]` | ISR `●` | 60 s | A public itinerary is the same for everyone. Data is fetched on the server; the favourite heart, report button and clone form are client islands. A private or hidden itinerary returns 404. |
| `/hotels` | Dynamic `ƒ` | — | Availability depends on the dates and guests in the query string. |
| `/hotels/[id]` | ISR `●` | 300 s | Hotel profile, photos and amenities change rarely. Room availability, reviews and booking run in the client component, which still calls the API live. |
| `/flights` | Dynamic `ƒ` | — | Search results depend on the query string. |
| `/flights/[id]` | Dynamic `ƒ` | — (`no-store`) | Server-rendered for SEO but never cached: seat counts and prices change with every booking. |
| `/flights/book`, `/checkout` | Dynamic `ƒ` | — | Signed-in booking flow with live prices and holds. |
| `/bookings/**`, `/dashboard/**`, `/account/**`, `/notifications`, `/admin/**` | Dynamic `ƒ` | — | Personal or role-restricted data read with the session cookie. Never cached. |
| `/login`, `/register`, password and email pages, `/flights/seats` | Static `○` shell | — | Static form shells; everything personal happens in the browser. |

## Refreshing cached pages on demand

ISR alone would leave a changed page stale for its whole window. That includes
a cached 404 for a story opened before it was published, and a public copy of an
itinerary its owner has just made private. So after the app changes public
content it calls `POST /revalidate` (`app/revalidate/route.ts`, helper
`lib/revalidate.ts`), which runs `revalidatePath` for the affected page and the
author pages. It is called when a story is edited, published, unpublished or
deleted, or its images change; on any itinerary edit or delete; when a hotel
moderator edits the hotel or its photos; and when an administrator hides or
deletes a reported post or itinerary. The handler only marks pages stale, so it
needs no session, but it requires the app's CSRF header and a valid id.

## Loading and errors

`flights`, `hotels`, `itineraries`, `bookings`, `account`, `dashboard` and `admin`
each have a `loading.tsx` (shown while the server renders) and an `error.tsx`
(a client error boundary whose "Try again" calls `retry()`, which re-fetches the
server data). Both are built from `components/route-states.tsx`.

## Where the numbers live

The revalidate values are in `REVALIDATE` in `frontend/lib/public-server.ts`.
Route files repeat them as literals because Next.js reads `export const revalidate`
at build time and only accepts a literal there.
