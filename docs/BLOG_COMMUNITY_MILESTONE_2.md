# Blog & Community — Milestone 2

Contributor: Magdy Mostafa
Course: Software Project I
Semester: Winter 2026
Assigned responsibility: Blog & Community frontend
Deadline: 11 December 2026

## Implementation scope

The implementation extends the existing Triplify frontend and integrates
with the NestJS backend. It does not replace teammates' assigned modules.

Sources: official project description, reviewed requirements workbook,
existing frontend handoff, and repository API contracts.

## Implemented routes

- /blog — public community listing, search and tag filtering
- /blog/[id] — public post details and interactions
- /blog/authors/[id] — public author profile
- /account/blog — private My Posts workspace
- /account/blog/new — create a draft or published post
- /account/blog/[id]/edit — edit owned posts

## Requirements

| Requirement | Implementation |
|---|---|
| BLG-01 | Create drafts and published posts with title, body, tags and media |
| BLG-02 | Public post listing and detail pages |
| BLG-03 | Private paginated My Posts workspace |
| BLG-04 | Owner-only editing and confirmed deletion |
| BLG-05 | Visible comments with chronological pagination |
| BLG-06 | Like/unlike, count refresh and persistent viewer status |
| BLG-07 | Edit and delete owned comments |
| BLG-08 | Tag normalization, validation and filtering |
| BLG-09 | Search by title, tag or author; engagement ranking before pagination |
| BLG-10 | Image upload, removal, retry and private owner previews |
| BLG-12 | Author information, published posts and public itineraries |
| ACC-10 | Sign-in return navigation |
| GEN-02–05 | Validation, confirmation, empty states and pagination |
| GEN-07, GEN-09–10 | Reporting and integration with existing moderation |
| GEN-08 | Image type, size and quantity restrictions |
| GEN-13 | Backend authorization and validation |
| GEN-14–17 | Navigation, feedback, accessibility and responsive UI |

## Additional backend improvements

- Rank matching posts by likes plus visible comments before pagination.
- Use publication date and ID as deterministic ranking tie-breakers.
- Exclude moderated and deleted comments from aggregate counts.
- Retrieve authenticated viewer like status without changing the like.
- Allow authenticated owners to preview their saved private images.
- Preserve public restrictions on drafts and moderated content.
- Add regression tests for ranking, likes, and image authorization.

## Architecture and security

Public routes use dynamic server-side rendering and uncached reads to
avoid serving stale private or moderated content.

Private pages use the shared authenticated API client. Backend guards
and ownership checks remain authoritative.

Image previews use an authenticated owner-only endpoint. Browser tests
verify access by the owner and rejection of guests and other users.

The like-status endpoint returns viewer-specific data with private,
no-store caching.

## Verification

Previously verified on Node.js 24.22.3:

- Backend production build: passed.
- Backend unit tests: 137/137 passed across 21 suites.
- Content moderation integration suite: 12/12 passed.
- Blog ranking, persistent likes and private image authorization: passed.

Final frontend verification:

- ESLint completed successfully.
- TypeScript checking passed.
- Frontend unit tests passed.
- Production build passed.
- Blog and Community browser scenario passed.
- Six existing team browser workflows passed in a separate run.

The browser suites were run separately because an earlier combined
run exposed a non-unique REPORT_HIDE locator in the existing admin test.
No unrelated teammate test or production module was changed to hide
that issue.

Browser screenshots were collected for manual visual review.

## Known limitations and coordination

- Owned post lookup uses the existing paginated private endpoint.
- Public pages use uncached SSR instead of ISR to preserve fresh visibility.
- Image upload retries reconcile saved images but are not a general
  server-side exactly-once guarantee.
- Public itinerary cards are displayed without unverified teammate routes.
- BLG-13 itinerary attachment bonus is not implemented.
- Existing administration, itinerary and other teammate modules remain
  outside the assigned implementation scope.
- Automated checks do not replace final manual visual review or CI.

## Evaluation walkthrough

1. Open Community and demonstrate search and tags.
2. Create a draft and demonstrate its private image preview.
3. Publish the draft and open its public detail page.
4. Like the post and refresh to demonstrate persistent state.
5. Create, edit and delete a comment.
6. Report a post or comment and demonstrate moderation integration.
7. Open the author profile and My Posts workspace.

## Pull request

Title: Implement Blog and Community frontend (BLG-01–10, BLG-12)

Source: feature/frontend-blog-community
Destination: main, as confirmed by the team lead.

Do not merge before team review.

## Dependency verification

Repaired lockfile passed clean installation with npm 11 and retained existing package versions. Final application verification performed using the repaired dependencies.

## Final visual quality follow-up

Mobile, tablet and desktop layouts were reviewed.

- Replaced the white 1x1 test image with a valid colored PNG.
- Verified that expected public and private images load.
- Corrected stale validation messages in the story editor.
- Resolved both frontend lint warnings.
- Retained direct API image requests for visibility enforcement.
- Used retryable image-loading assertions for browser screenshots.

Final frontend lint, TypeScript, unit tests, production build
and Blog & Community browser verification passed.

Cross-platform CI and team review remain pending.
