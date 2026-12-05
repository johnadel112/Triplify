# Blog & Community — Milestone 2 handoff

Contributor: Magdy Mostafa | Software Project I (ICS 501), Winter 2026 | 11 December 2026 deadline.

## Source and scope

- GIU Travel Planning and Booking Platform project description, pages 5–6 (scope and milestone), 9–11 (blog API and rendering), 11–14 (Git and AI log).
- `Final_ SP1_Reviewed_Requirements.xlsx`, Mandatory rows 74–94, 100, 102–105, and ACC-10 row 9; Bonus rows 10, 12. No separate Milestone 2 rubric was supplied.
- John's assignment of Blog & Community (`BLG`, applicable `GEN`); `docs/FRONTEND_MILESTONE_2.md`; Nest controllers, DTOs, blog/report services, media, schema, and Swagger setup in `backend/src`.
- Source snapshot: GitHub ZIP comment `25c956ecdf62d5236f3e8f33e11260c0286cd946`, matching the GitHub main commit inspected through the connector. Remote feature branch was not found during that inspection. ZIP has no original `.git` history; a local synthetic baseline was used to produce the patch. GitHub terminal DNS and npm registry DNS are unavailable in this environment. The patch must be applied to the genuine branch in a real clone; no remote changes were performed.
- The PDF recommends feature branches from develop; the task expressly instructs main and the repository's frontend handoff identifies main as the newer integration base. Recheck with John if refs have changed. Do not push or create a PR without approval.

## Routes and contracts

All browser requests reuse `apiRequest` with credentialed cookies, no-store, CSRF, and refresh behavior. All URLs below are relative to `/api`; backend DTOs and authorization are authoritative. Public server reads use the server-only `BACKEND_API_URL` and never forward cookies.

| Requirement | Workbook criterion / route | Actual contract | Verification status |
|---|---|---|---|
| BLG-01 | Required title/body, tags/media optional, draft/publish: `/account/blog/new` | POST `/blog/posts` | Form and adapter implemented; E2E written, unrun |
| BLG-02 | Public paginated listing/filter, detail including all post fields and interactions: `/blog`, `/blog/[id]` | GET `/blog/posts?q=&tag=&page=`, GET `/blog/posts/:id`, comments GET | SSR/route code implemented; E2E written, unrun |
| BLG-03 | Own posts including drafts and counts/status/date: `/account/blog` | GET `/blog/posts/mine?status=&page=` | Isolated owned-pagination test passed; UI runtime pending |
| BLG-04 | Owner edit/delete: `/account/blog/[id]/edit`, My Posts | PATCH and DELETE `/blog/posts/:id`; delete body `{confirmation:true}` | Adapter confirmation tested; E2E written, unrun |
| BLG-05 | Comment on published post, 1–500 chars, chronological order | GET/POST `/blog/posts/:id/comments` | Backend returns newest-first, not confirmed oldest-first; UI respects server pagination. E2E written, unrun |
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

The actual controller paths differ from the PDF examples; use actual source. The repo exposes only `/blog/posts/mine` for owned data. Direct edit links scan the paginated private list and abort on navigation; this works within the contract but can be slow for large lists and concurrent changes may shift pages. Request `GET /blog/posts/mine/:id` restricted to owners (return complete owned post/status/media metadata, including hidden status). Request an authenticated, owner-only media route for draft/hidden images, with no-store and validated storage keys. The public media endpoint intentionally denies drafts and hidden content; the editor displays private filenames, not their bytes. Saved published images may also be unavailable after moderation. Public details return no viewer-specific `liked` flag; request a private `GET /blog/posts/:id/viewer-state` returning `{liked}`. Until then UI says the initial state is unknown and uses the toggle response. The like mutation is not idempotent; no automatic mutation retry after ambiguous transport errors (existing auth refresh handles 401). Image retry preserves the created post ID and selected files in memory, but browser reload requires reselecting files. If an upload response is lost after server commit, reload owned post to check saved images before retry; server idempotency is not provided.

BLG-09 server aggregation must rank ALL matching published/visible posts by likes + visible comments before skip/limit with newest tie-breaker. Do not sort a single page to simulate compliance. BLG-05 currently lists newest-first; confirm expected chronology with instructor or change server ordering if oldest-first is required. `BlogPostsService.present` counts all comments, including hidden ones; detail uses the visible comments endpoint total once loaded. Listing/author/My Posts counts still rely on backend aggregate and may be inconsistent after moderation. GEN-10 private visibility for hidden comments and owner/admin hidden media not fully exposed by backend; hidden content must not be leaked via public reads. Admin report details currently lack target preview; coordinate with John. Public author itinerary cards show only fields returned by the backend; coordinate final itinerary links with Yassin. No backend code has been changed.

## Verification performed in archive workspace

- Global TypeScript strict compile of `lib/blog.ts`, `lib/api.ts`, `lib/types.ts` and `lib/blog-server.ts` with a minimal `process`/`server-only` declaration: passed. This is **not** the full frontend typecheck.
- TypeScript transpilation/syntax scan of all 19 new/changed TS/TSX files: zero diagnostics before final formatting; rechecked on final source.
- Six independent Node tests using the compiled real adapter and real `apiRequest` with stubbed fetch passed: DTO/tag normalization; file count/type/size; encoded search and private paginated draft lookup; deletion confirmation and multipart CSRF; like state and duplicate reporting; cancellation before private lookup. No backend runtime was invoked by these tests.
- Added Vitest cases in `frontend/lib/blog.test.ts` and Playwright scenario in `frontend/tests/blog-community.spec.ts`. Neither framework ran here; npm ci --offline failed ENOTCACHED, npm ping failed EAI_AGAIN. `npm run lint` failed missing eslint; `npm run typecheck` failed missing React/Next/types; `npm test` failed missing vitest; `npm run build` failed missing next; `npm run test:e2e` could not invoke the project's Playwright CLI. Live Swagger/OpenAPI and disposable Mongo replica-set browser verification remain pending. Current runtime Node 22.16.0 is below frontend engine >=22.22.3. No live Atlas data or credentials were used.

## Apply patch to real clone (no push)

1. `git fetch origin`; `git status --short`; ensure no unrelated uncommitted changes. `git rev-parse origin/main` should equal the snapshot above, otherwise inspect differences with John before applying.
2. If assigned branch does not exist locally or remotely, `git switch -c feature/frontend-blog-community origin/main`. If it exists, switch to it and preserve existing work, then reconcile changes. Do not reset or overwrite teammate work.
3. From repository root, `git apply --check /path/to/Triplify-Blog-Community.patch`, then `git apply /path/to/Triplify-Blog-Community.patch` only if check passes. Inspect `git diff` and `git status`.
4. Install a supported Node version (>=22.22.3) and repository dependencies: `cd backend && npm ci && npm run build`, then `cd ../frontend && npm ci`. Set local env as per repository docs; use disposable database for tests, not the team Atlas. Copy example env files only as needed and never commit credentials.
5. In frontend: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npx playwright install chromium` if required, `npm run test:e2e`. The existing Playwright setup starts Nest and Next and a disposable replica set, and may download MongoDB binaries. Confirm test fixtures and real routes. Resolve all failures and report actual results. Inspect generated screenshots manually. Check `/api/docs` in a local backend. Do not push until authorized.
6. `git diff --check`. After reviewing and testing, commit on your feature branch with meaningful requirement IDs (e.g. `feat(blog): implement community frontend BLG-01–12 GEN-08 GEN-09`). Review GitHub requirements and John's integration base before a PR.

## Evaluation walkthrough

As a guest open Community, filter by keyword and tag, open a public story and author profile. Explain why the pages use fresh SSR instead of shared ISR (moderation and visibility). Sign in as a traveler and create a draft, select images, save and reopen via My Posts, verify an unrelated user cannot open the editor or public draft. Publish and open the public story. Demonstrate tags, media, comments, editing/deletion ownership, like toggle and reporting. Explain the unknown first-load like state and private draft media gap. As John/admin, resolve a report and reload listing/detail/author/comment/media as applicable. Show the actual requests through browser network/Swagger and confirm backend authorization. Explain why search rank is still blocked by server contract; do not present it as accepted. Run the full test scripts and use actual output for evaluation.
