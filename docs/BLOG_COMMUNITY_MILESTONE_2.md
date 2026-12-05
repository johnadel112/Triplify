# Blog & Community — Milestone 2 handoff

Contributor: Magdy Mostafa | Software Project I (ICS 501), Winter 2026 | 11 December 2026 deadline.

## Source and scope

- GIU Travel Planning and Booking Platform project description, pages 5–6 (scope and milestone), 9–11 (blog API and rendering), 11–14 (Git and AI log).
- `Final_ SP1_Reviewed_Requirements.xlsx`, Mandatory rows 74–94, 100, 102–105, and ACC-10 row 9; Bonus rows 10, 12. No separate Milestone 2 rubric was supplied.
- John's assignment of Blog & Community (`BLG`, applicable `GEN`); `docs/FRONTEND_MILESTONE_2.md`; Nest controllers, DTOs, blog/report services, media, schema, and Swagger setup in `backend/src`.
- The assigned local branch starts at GitHub main commit `25c956ecdf62d5236f3e8f33e11260c0286cd946`. The local Git tree and signed commit match the remote object IDs. This checkout has shallow history. The archived patch applied cleanly and produced the same file contents as the supplied implementation ZIP.
- The team’s frontend handoff uses main as its integration base. The course describes a PR into develop. John should confirm the destination before opening a PR so the review shows only the feature changes.

## Routes and contracts

All browser requests reuse `apiRequest` with credentialed cookies, no-store, CSRF, and refresh behavior. All URLs below are relative to `/api`; backend DTOs and authorization are authoritative. Public server reads use the server-only `BACKEND_API_URL` and never forward cookies.

| Requirement | Workbook criterion / route | Actual contract | Verification status |
|---|---|---|---|
| BLG-01 | Required title/body, tags/media optional, draft/publish: `/account/blog/new` | POST `/blog/posts` | Form and adapter implemented; E2E written, unrun |
| BLG-02 | Public paginated listing/filter, detail including all post fields and interactions: `/blog`, `/blog/[id]` | GET `/blog/posts?q=&tag=&page=`, GET `/blog/posts/:id`, comments GET | SSR/route code implemented; E2E written, unrun |
| BLG-03 | Own posts including drafts and counts/status/date: `/account/blog` | GET `/blog/posts/mine?status=&page=` | Isolated owned-pagination test passed; UI runtime pending |
| BLG-04 | Owner edit/delete: `/account/blog/[id]/edit`, My Posts | PATCH and DELETE `/blog/posts/:id`; delete body `{confirmation:true}` | Adapter confirmation tested; E2E written, unrun |
| BLG-05 | Comment on published post, 1–500 chars, chronological order | GET/POST `/blog/posts/:id/comments` | Frontend maps the API’s newest-first pages to oldest-first windows of ten. New comments open on the final page. Verified across 0–32 visible comments. E2E written, unrun |
| BLG-06 | One like per user, remove like, count | POST `/blog/posts/:id/like` toggle returns `{liked,message}` | Adapter returned-state check passed; UI state and browser behavior pending |
| BLG-07 | Own comment edit/delete | PATCH/DELETE `/blog/comments/:id` | Owner-only UI controls and confirmation; E2E written, unrun |
| BLG-08 | ≤5 tags, ≤30 chars, editable and clickable | PATCH `/blog/posts/:id`; GET `/blog/posts?tag=` | Normalization and duplicate validation checked; UI runtime pending |
| BLG-09 | Search title/tag/author; rank by likes+comments descending and newest tie-breaker | GET `/blog/posts?q=&tag=&page=` also exposed at `/blog/posts/search` | Search and shareable filters implemented; **ranking not met by existing backend**, which orders by publishedAt and ID. Do not claim full acceptance until server-side ranking before pagination is fixed |
| BLG-10, GEN-08 | JPG/PNG only, ≤5 MB each, ≤5/post, remove | POST `/blog/posts/:id/images` (`images` FormData), DELETE `/blog/posts/:id/images/:imageId` | Limits and multipart checked; backend verifies file signatures; preview/retry workflow browser test written, unrun |
| BLG-12 | Author name, join date, published posts and public itineraries: `/blog/authors/[id]` | GET `/blog/authors/:id?page=` | Source implemented; both lists use server page, public itineraries displayed (no unverified teammate route linked); E2E unrun |
| ACC-10 | Guest login return to restricted action | Existing `ProtectedRoute` + safe login return, public detail sign-in link | Uses existing navigation; browser test written, unrun |
| GEN-02, GEN-03, GEN-04, GEN-05 | Field errors, destructive confirmation, empty states, page size ten | Existing DTOs, validation errors, collections | Form/UI source and focused validation checked, runtime pending |
| GEN-07, GEN-09, GEN-10 | Report reason, once per item, admin dismiss/hide/delete, audit | POST `/reports` with `{targetType:'POST'|'COMMENT',targetId,reason}`; John's `/admin/reports` resolves via PATCH `/admin/reports/:id` | Duplicate 409 handled; backend moderation wiring inspected, not runtime-verified; E2E written |
| GEN-13 | Backend validation/auth | Existing Nest guards and services | No backend changes; frontend does not replace server security |
| GEN-14–17 | Navigation, efficient flows, responsiveness, feedback, consistent design | Shared layout, styles, components and scoped CSS | Source implemented; visual/browser verification pending |

BLG-13 (itinerary attachment) is bonus, and BON-02 concerns hotels/public itineraries, not blog favourites. Neither implemented. GEN-01 notifications, GEN-07 audit UI, GEN-10 admin UI belong to their assigned teammates; this change uses their existing contracts. No unrelated features were altered.

## Rendering, privacy, and source conflicts

The PDF suggests dynamic SSR for blog list/search, ISR/static for public details and authors, dynamic SSR + client components for editor/drafts, and client components for likes/comments. Public routes intentionally use dynamic SSR with `cache: 'no-store'`, including detail and author routes: no safe cross-user moderation/publish/edit cache invalidation was verified. Links to public post/detail disable prefetch. Private data is fetched only in the guarded client workspace, never embedded in a shared public response. Media URLs are validated and loaded directly without Next's image optimizer so Nest checks current visibility on each request. Fresh navigation/reload is required; this is not a live moderation event stream or guarantee about already-rendered pages/browser history.

The actual controller paths differ from the PDF examples; use actual source. The repo exposes only `/blog/posts/mine` for owned data. Direct edit links scan the paginated private list and abort on navigation; this works within the contract but can be slow for large lists and concurrent changes may shift pages. Request `GET /blog/posts/mine/:id` restricted to owners (return complete owned post/status/media metadata, including hidden status). Request an authenticated, owner-only media route for draft/hidden images, with no-store and validated storage keys. The public media endpoint intentionally denies drafts and hidden content; the editor displays private filenames, not their bytes. Saved published images may also be unavailable after moderation. Public details return no viewer-specific `liked` flag; request a private `GET /blog/posts/:id/viewer-state` returning `{liked}`. Until then UI says the initial state is unknown and uses the toggle response. The like mutation is not idempotent; no automatic mutation retry after ambiguous transport errors (existing auth refresh handles 401). Image retry preserves the created post ID and selected files in memory, but browser reload requires reselecting files. Retry reads the current owned post before uploading again. If the saved image IDs changed, it shows the saved list and asks the author to select any missing files. Concurrent in-flight requests still need server-side idempotency for an exact-once guarantee.

BLG-09 server aggregation must rank ALL matching published/visible posts by likes + visible comments before skip/limit with newest tie-breaker. Do not sort a single page to simulate compliance. BLG-05 translates visible totals and offsets across at most two backend windows in addition to the first-page read. A changed total triggers one fresh attempt. `BlogPostsService.present` counts all comments, including hidden ones; detail uses the visible comments endpoint total once loaded. Listing/author/My Posts counts still rely on backend aggregate and may be inconsistent after moderation. GEN-10 private visibility for hidden comments and owner/admin hidden media not fully exposed by backend; hidden content must not be leaked via public reads. Admin report details currently lack target preview; coordinate with John. Public author itinerary cards show only fields returned by the backend; coordinate final itinerary links with Yassin. No backend code has been changed.

## Evaluation walkthrough

| At the evaluation | What to show or explain |
|---|---|
| What did you implement? | Three public views (Community search, post details, author) and three private views (My Posts, new story, edit story). Open a story and follow its author to show how they connect. |
| Where does the data come from? | Next.js reads public content from Nest on the server for each request. The browser sends edits through the shared API client, which includes the session cookie and CSRF header. Nest checks ownership and permissions. |
| How do drafts stay private? | Save a draft, reopen it under My Posts, then visit its public URL as a guest. The editor reads the current user’s owned list. Public requests only return published, visible posts. Draft image filenames remain available to the author. |
| What happens when an upload fails? | The API saves the post first and returns an ID. The editor retains that ID and the selected files. Retry checks the server’s saved images before resending. This avoids creating a second post and handles a lost upload response. |
| How are comments and likes handled? | Comments display oldest first in groups of ten. Only the writer sees the comment edit/delete controls. A like click sends one toggle request. Its response determines Like or Unlike, followed by a fresh count. The first public read has no per-user like flag. |
| How does moderation work? | A traveler submits a reason. A second report returns a conflict. The existing administration screen resolves the report. Reload the public page to demonstrate visibility changes. |
| What is the remaining search dependency? | The API filters by title, tag or author and returns ten posts at a time, ordered by publication date. BLG-09 requires the backend to rank all matching posts by likes plus comments before pagination, using date as the tie-breaker. |

## Local verification

The adapter and server-read modules passed an isolated strict TypeScript check. Six Node checks used the actual compiled adapter with a stubbed HTTP transport. They covered chronology across page boundaries and changing totals, owned-only lookup and cancellation, field and file limits, CSRF and delete confirmation, and like/report responses. Full application and browser results are recorded below when available.

The Playwright scenario exercises all six feature screens with a disposable database. Its screenshot checkpoints cover widths of 390, 768 and 1440 pixels. To run alongside another application using port 3000, set `TRIPLIFY_E2E_API_PORT=3100` and `BACKEND_API_URL=http://127.0.0.1:3100` before building the frontend and running Playwright.

## Proposed pull request

**Title** — Implement Blog and Community frontend (BLG-01–10, BLG-12)

**Scope** — Six Next.js routes, navigation into Community and My Posts, typed calls to the existing blog and reporting APIs, and browser coverage for author, reader, guest and administrator interactions. The feature uses the existing account, administration and itinerary services.

**Review focus** — Check guest-to-login return navigation, owner-only draft handling, oldest-first comment pagination, image retry after a lost response, and visibility after moderation. BLG-09 score ordering and the backend’s aggregate counts for moderated comments are open integration points.
