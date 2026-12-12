# Evaluation seed

`scripts/seed-evaluation.ts` builds every row of the evaluation seed list for one evaluation date **D**
(Cairo time). Every seeded document gets a fixed id derived from its seed id, so ids stay the same
across restores. Every Confirmed booking is paid with a real, confirmed Stripe **test** PaymentIntent.

## Before the first run

1. `backend/.env` has `MONGODB_URI`, `STRIPE_SECRET_KEY` (sk_test_…), `STRIPE_WEBHOOK_SECRET`, `JWT_ACCESS_SECRET`
   and optionally `ADMIN_SEED_EMAIL` / `ADMIN_SEED_PASSWORD` / `ADMIN_SEED_NAME` (A1), `SEED_PASSWORD`
   (all other accounts, default `Triplify2026!`) and `SEED_EMAIL_DOMAIN` (default `triplify.test`).
2. The official reference datasets are imported (`npm run seed:reference`). The seed never invents
   cities or airports. It looks up the Luxor city (`SEED_SECOND_CITY`, default `luxor`) and airport
   (`SEED_SECOND_AIRPORT`, default `LXR`) and stops if they are missing. `src/reference-data/seed-data.ts`
   includes the official sheet's Luxor rows (city `luxor`, airport LXR "Luxor Airport", EG,
   Africa/Cairo), so `npm run seed:reference` reports 9 cities and 9 airports. Leave
   `SEED_SECOND_CITY` / `SEED_SECOND_AIRPORT` unset unless you use another official city.
3. Run `npm run stripe:listen` while seeding. It is not required, because the seed writes the payment
   records itself, but webhooks for the seed's PaymentIntents are harmless and keep the dashboard
   consistent.

## Commands (run from `backend/`)

| When | Command |
|---|---|
| Day before or morning of D: full seed (also the **restore** after each evaluation) | `npm run seed:eval -- --date 2026-12-14` |
| Right before ACC-S03 / ACC-S06 / FLT-S08 / ITN-S05 | `npm run seed:eval -- --reapply u4` · `--reapply s1` · `--reapply hold-f5` · `--reapply fx` (or `--reapply` for all four) |
| Any time: fill the "Ready?" column | `npm run seed:eval -- --check` (add `--stripe` to verify every PaymentIntent with Stripe) |
| Remove all seed data | `npm run seed:eval -- --wipe` |

`--check`, `--reapply` and `--wipe` reuse the date stored by the last full seed. D must be between
today and 3 days ahead, so that the "past" rows (completed stays, departed flight, earlier refund)
really are in the past.

The run writes `seed-output/`:

- `evaluation-card-<D>.md`: accounts and passwords, every id, flight local and UTC times, the EMPTY
  search, booking references, expected refunds (FB3 = 500, HB4 = 450), and the values prepared for
  live steps (NEW-MOD, registration e-mail, AL3, H3).
- `ready-<D>.md`: the Ready? column.
- `S1-cookies.txt`: the idle U2 session cookies, with curl commands.
- `test-files/`: valid.jpg, valid.png, doc.pdf, big.jpg (> 5 MB), image-1…6, airline-logo.png,
  hotel-photo.jpg.

A full run wipes only seed-owned data before rebuilding: seed accounts, AL1/AL2/AL4, H1/H2/H4 and
everything that belongs to them, plus whatever was created live from the prepared values (the
NEW-MOD and registration e-mails, AL3 "Evaluation Air Three" / code Q3, H3 "Evaluation Pyramids
Hotel"). Reference data, demo flights and hotels, other users, the admin account and the audit log
are kept.

## Choices the seed list left open

- **Extra accounts:** X1–X10 are community accounts. P4–P14 need 11 different authors and RV1 needs
  11+ reviewers, but U1–U7 alone are not enough.
- **RV1** has 12 reviews (U2, U5, U6, U7, X1–X8), so 11 stay visible after REP3 hides one.
- **Owners and placements:** FB2 = U1 on F2, cancelled on D-2 with a 100% refund. HB6 = U1 on R2
  for D+3 to D+5, cancelled on D-1 with a 50% refund. FB7 = U2 on F3 (seat released). HB3 = U2 on
  R3 for D+10. HOLD-F5 = U7. C2 (reported) is on P2, and C3 (direct moderation) is on P3.
  REP1–REP4 come from U2, U7, X9 and X10.
- **NOT1:** U1 has unread notifications for booking confirmation (FB1, HB2), cancellation, refund
  and schedule change (FB1 on F4).

## Bonus rows

- **BON-CHG:** F12 (Q1108) and F13 (Q1109) are AL1 CAI → FRA flights on D+15 and D+16 with the same
  cabins, fare and baggage, and seat maps (Business 1A–2F, Economy 10A–14F). FB8 is U2's Confirmed,
  paid booking on F12 with seat 10A. Changing it to F13 clears the seat; U2 then picks one on F13.
  Single use until the next full seed.
- **BON-AN:** the admin analytics read live data. U2 has four favourites (H1, F1, I2, P2) so every
  favourite type is counted.
- **BON-MAIL:** not claimed. The live backend shares this database and its mail worker, so a local
  test inbox would compete for the same mail queue.

A full seed now ends with `80/82 rows ready, 2 manual, 0 not yet`.

## Known gaps and conflicts

- **FX1 and FXF.** A full seed stores today's FXRatesAPI rates in `fx_rates` (base USD, with the rate
  date); `FxRatesService` reads them after a restart instead of calling the API again. Refresh them on
  the day with `npm run seed:eval -- --reapply fx`. For FXF set `FXRATES_SIMULATE_FAILURE=true` (or
  `FXRATES_API_URL` to an unreachable URL) in `backend/.env` and restart the backend: cached rates are
  shown as stale, and with no cached rates conversion returns 503. Set it back to `false` afterwards.
- **I1 and F11 conflict.** The seed list ends I1 in Luxor on D+8 and puts H4 checkout on D+9, but
  F11 leaves from CAI on D+8. It is seeded exactly as listed.
- **Moderation shrinks the Luxor search set.** REP1 (P5) and MOD1 (P6) are inside the P4–P14 search
  set. After ADM-S04 the set has 9 visible posts. Run the blog search slots first, or restore.
