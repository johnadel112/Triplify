/**
 * Demo flight schedule for "Demo Nile Air", so flight search has something to
 * show. Every pair of the eight reference airports (28 routes), both
 * directions, three departures a day, every day for the next DAYS days.
 *
 * Times are local at each airport and converted with the airport's time zone,
 * exactly as FlightsService.createFlight does. Re-running is safe: a flight is
 * keyed on (airline, flight number, departure date), only missing ones are
 * inserted and an existing one is never changed, so re-run it to roll the
 * schedule forward. Flight numbers DN200–DN399 are reserved for this script.
 * Numbers follow the order of ROUTES then EXTRA_DEPARTURES, so only ever
 * append to those lists, never reorder them.
 *
 *   npm run seed:demo-flights            add the schedule
 *   npm run seed:demo-flights -- --dry-run count what would be added, write nothing
 *   npm run seed:demo-flights -- --remove  delete unbooked demo flights
 */
import 'reflect-metadata';
import 'dotenv/config';
import mongoose, { Types } from 'mongoose';
import moment from 'moment-timezone';
import { buildMongoConnectionUri, configureMongoDns } from '../src/config/mongodb-dns';
import { AirlineProfile, AirlineProfileSchema, Flight, FlightSchema } from '../src/flights/flights.schema';
import { Airport, AirportSchema } from '../src/reference-data/reference.schema';

const AIRLINE_NAME = 'Demo Nile Air';
const DAYS = 365;
const DEMO_NUMBERS = /^DN[23]\d\d$/;

/* [from, to, minutes in the air, economy fare in USD, long haul?, local departure times] */
const ROUTES: [string, string, number, number, boolean, string[]][] = [
  ['CAI', 'DXB', 215, 210, false, ['08:15', '19:40']],
  ['CAI', 'LHR', 320, 320, false, ['09:30', '16:05']],
  ['CAI', 'RUH', 145, 160, false, ['11:10']],
  ['CAI', 'CDG', 290, 300, false, ['07:45']],
  ['CAI', 'FRA', 265, 290, false, ['13:20']],
  ['DXB', 'LHR', 460, 520, true, ['02:40']],
  ['DXB', 'RUH', 125, 140, false, ['15:55']],
  ['DXB', 'HND', 590, 780, true, ['22:30']],
  ['LHR', 'JFK', 480, 540, true, ['10:50']],
  ['CDG', 'JFK', 505, 560, true, ['13:35']],
  ['FRA', 'JFK', 535, 570, true, ['12:10']],
  ['LHR', 'CDG', 80, 110, false, ['18:25']],
  // The other 16 pairs, so every reference airport connects to every other.
  ['CAI', 'JFK', 665, 720, true, ['01:30', '10:15', '14:40']],
  ['CAI', 'HND', 780, 850, true, ['00:45', '12:30', '22:05']],
  ['DXB', 'CDG', 445, 480, true, ['03:05', '08:50', '14:25']],
  ['DXB', 'FRA', 410, 460, false, ['02:55', '09:35', '15:10']],
  ['DXB', 'JFK', 840, 820, true, ['02:15', '08:30', '10:05']],
  ['LHR', 'RUH', 380, 450, false, ['09:00', '14:15', '21:50']],
  ['LHR', 'FRA', 95, 120, false, ['06:50', '12:35', '19:15']],
  ['LHR', 'HND', 840, 900, true, ['09:55', '11:40', '19:20']],
  ['JFK', 'RUH', 750, 780, true, ['11:20', '16:30', '22:45']],
  ['JFK', 'HND', 830, 880, true, ['11:00', '13:25', '17:50']],
  ['CDG', 'RUH', 370, 430, false, ['10:35', '13:50', '20:40']],
  ['CDG', 'FRA', 75, 105, false, ['07:10', '12:55', '18:45']],
  ['CDG', 'HND', 830, 880, true, ['10:20', '13:05', '19:35']],
  ['HND', 'RUH', 720, 760, true, ['00:20', '11:15', '22:55']],
  ['HND', 'FRA', 820, 860, true, ['09:40', '12:20', '21:30']],
  ['RUH', 'FRA', 355, 410, false, ['01:40', '08:05', '15:35']],
];

/* More daily departures on the first 12 routes, so each has three a day. */
const EXTRA_DEPARTURES: [string, string, string[]][] = [
  ['CAI', 'DXB', ['13:55']],
  ['CAI', 'LHR', ['22:40']],
  ['CAI', 'RUH', ['06:20', '18:35']],
  ['CAI', 'CDG', ['12:15', '20:30']],
  ['CAI', 'FRA', ['06:55', '18:10']],
  ['DXB', 'LHR', ['07:45', '14:30']],
  ['DXB', 'RUH', ['07:10', '21:25']],
  ['DXB', 'HND', ['02:50', '10:40']],
  ['LHR', 'JFK', ['08:25', '16:40']],
  ['CDG', 'JFK', ['10:05', '18:20']],
  ['FRA', 'JFK', ['09:15', '16:50']],
  ['LHR', 'CDG', ['07:30', '13:10']],
];

/* A small, repeatable day-to-day fare swing (−10 % … +15 %). */
function fareFactor(seed: string) {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return 0.9 + (h % 26) / 100;
}

function cabins(fare: number, longHaul: boolean) {
  const r = (n: number) => Math.round(n);
  return {
    economy: { seatCount: 150, price: r(fare), freeBags: 1, maxBagWeightKg: 23 },
    ...(longHaul
      ? { premiumEconomy: { seatCount: 24, price: r(fare * 1.7), freeBags: 2, maxBagWeightKg: 23 } }
      : {}),
    business: { seatCount: 20, price: r(fare * 3), freeBags: 2, maxBagWeightKg: 32 },
    ...(longHaul ? { first: { seatCount: 8, price: r(fare * 5.5), freeBags: 3, maxBagWeightKg: 32 } } : {}),
  };
}

/*
 * Seat maps (FLT-28), so travellers can pick seats when booking. Rows run
 * front to back across the cabins, so labels never repeat between cabins:
 * first 2-2, business 2-2, premium economy and economy 3-3. Each cabin has
 * exactly as many seats as its capacity, as the seat-map endpoint requires.
 */
function seatRows(firstRow: number, rows: number, letters: string) {
  const seats: string[] = [];
  for (let r = 0; r < rows; r += 1) for (const l of letters) seats.push(`${firstRow + r}${l}`);
  return seats;
}
function seatMaps(longHaul: boolean): Record<string, string[]> {
  if (!longHaul) return { business: seatRows(1, 5, 'ACDF'), economy: seatRows(6, 25, 'ABCDEF') };
  return {
    first: seatRows(1, 2, 'ACDF'),
    business: seatRows(3, 5, 'ACDF'),
    premiumEconomy: seatRows(8, 4, 'ABCDEF'),
    economy: seatRows(12, 25, 'ABCDEF'),
  };
}

async function run() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is required');
  configureMongoDns(process.env.MONGODB_DNS_SERVERS);
  await mongoose.connect(
    buildMongoConnectionUri(uri, process.env.MONGODB_DIRECT_HOSTS, process.env.MONGODB_REPLICA_SET),
    { autoIndex: false },
  );
  try {
    const Airlines = mongoose.model(AirlineProfile.name, AirlineProfileSchema);
    const Flights = mongoose.model(Flight.name, FlightSchema);
    const Airports = mongoose.model(Airport.name, AirportSchema);

    const airline = await Airlines.findOne({ name: AIRLINE_NAME, active: true, verified: true });
    if (!airline) throw new Error(`No active, verified airline named "${AIRLINE_NAME}"`);
    const airlineId = airline._id as Types.ObjectId;

    if (process.argv.includes('--remove')) {
      const { deletedCount } = await Flights.deleteMany({
        airlineId,
        flightNumber: DEMO_NUMBERS,
        hasConfirmedBookings: { $ne: true },
      });
      console.log(`Removed ${deletedCount} unbooked demo flights`);
      return;
    }

    const zones = new Map<string, string>();
    for (const a of await Airports.find().select('iataCode timeZone').lean()) zones.set(a.iataCode, a.timeZone);

    // One numbering pass over ROUTES then EXTRA_DEPARTURES keeps old numbers stable.
    const routes = new Map(ROUTES.map((r) => [`${r[0]}-${r[1]}`, r]));
    const schedule: (typeof ROUTES)[number][] = [
      ...ROUTES,
      ...EXTRA_DEPARTURES.map(([a, b, times]): (typeof ROUTES)[number] => {
        const r = routes.get(`${a}-${b}`);
        if (!r) throw new Error(`Extra departures for unknown route ${a}-${b}`);
        return [a, b, r[2], r[3], r[4], times];
      }),
    ];

    // The flights already scheduled, read once: the collection has no index on
    // (airline, number, date), so a query per flight would scan it each time.
    const existing = await Flights.find({ airlineId, flightNumber: DEMO_NUMBERS })
      .select('flightNumber departureDate departureAirport arrivalAirport')
      .lean();
    const have = new Set(existing.map((f) => `${f.flightNumber}|${f.departureDate}`));
    const routeOf = new Map(existing.map((f) => [f.flightNumber, `${f.departureAirport}-${f.arrivalAirport}`]));

    const docs = [];
    const backfill = [];
    let n = 200;
    const now = moment.utc();
    for (const [a, b, minutes, fare, longHaul, times] of schedule) {
      for (const [from, to] of [
        [a, b],
        [b, a],
      ]) {
        const depZone = zones.get(from);
        const arrZone = zones.get(to);
        if (!depZone || !arrZone) throw new Error(`Airport ${from} or ${to} is missing; run seed:reference`);
        for (const time of times) {
          const flightNumber = `DN${n++}`;
          const used = routeOf.get(flightNumber);
          if (used && used !== `${from}-${to}`)
            throw new Error(`${flightNumber} already flies ${used}, not ${from}-${to}; nothing was written`);
          // Demo flights seeded before seat maps existed get one now (only
          // those still without one, so a published map is never replaced).
          backfill.push({
            updateMany: {
              filter: {
                airlineId,
                flightNumber,
                $or: [{ seatMaps: {} }, { seatMaps: { $exists: false } }],
              },
              update: { $set: { seatMaps: seatMaps(longHaul) } },
            },
          });
          for (let d = 1; d <= DAYS; d++) {
            const day = moment.tz(depZone).add(d, 'days').format('YYYY-MM-DD');
            const dep = moment.tz(`${day}T${time}`, 'YYYY-MM-DDTHH:mm', depZone);
            if (dep.isBefore(now)) continue;
            const arr = dep.clone().add(minutes, 'minutes');
            if (have.has(`${flightNumber}|${day}`)) continue;
            docs.push({
              flightNumber,
              airlineId,
              departureAirport: from,
              arrivalAirport: to,
              departureTimeUtc: dep.utc().toDate(),
              arrivalTimeUtc: arr.utc().toDate(),
              departureDate: day,
              cabins: cabins(fare * fareFactor(flightNumber + day), longHaul),
              extraBaggagePricePerKg: 12,
              cancellationTiers: [
                { hoursBeforeDeparture: 168, refundPercentage: 90 },
                { hoursBeforeDeparture: 72, refundPercentage: 50 },
                { hoursBeforeDeparture: 24, refundPercentage: 0 },
              ],
              status: 'SCHEDULED',
              hasConfirmedBookings: false,
              seatMaps: seatMaps(longHaul),
            });
          }
        }
      }
    }
    if (n > 400) throw new Error('Demo flight numbers overflowed DN200–DN399');
    if (process.argv.includes('--dry-run')) {
      console.log(`Dry run: would add ${docs.length} flights (${n - 200} flight numbers, ${existing.length} already present)`);
      return;
    }
    let added = 0;
    for (let i = 0; i < docs.length; i += 2000) {
      added += (await Flights.insertMany(docs.slice(i, i + 2000), { ordered: false, lean: true })).length;
      console.log(`  ${added} / ${docs.length} inserted`);
    }
    const filled = await Flights.bulkWrite(backfill, { ordered: false });
    console.log(
      `Demo flights: ${added} added, ${existing.length} already present ` +
        `(${n - 200} flight numbers, ${DAYS} days, ${AIRLINE_NAME}); seat maps added to ${filled.modifiedCount}`,
    );
  } finally {
    await mongoose.disconnect();
  }
}

run().catch((error: unknown) => {
  console.error(`Demo flight seed failed: ${error instanceof Error ? error.message : 'unknown error'}`);
  process.exitCode = 1;
});
