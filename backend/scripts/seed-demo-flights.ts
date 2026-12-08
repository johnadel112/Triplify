/**
 * Demo flight schedule for "Demo Nile Air", so flight search has something to
 * show. 12 routes between the eight reference airports, both directions, every
 * day for the next DAYS days (two a day on CAI–DXB and CAI–LHR).
 *
 * Times are local at each airport and converted with the airport's time zone,
 * exactly as FlightsService.createFlight does. Re-running is safe: each flight
 * is upserted on (airline, flight number, departure date) and an existing one
 * is never changed. Flight numbers DN200–DN299 are reserved for this script.
 *
 *   npm run seed:demo-flights            add the schedule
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
const DAYS = 60;
const DEMO_NUMBERS = /^DN2\d\d$/;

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

    const ops = [];
    const backfill = [];
    let n = 200;
    const now = moment.utc();
    for (const [a, b, minutes, fare, longHaul, times] of ROUTES) {
      for (const [from, to] of [
        [a, b],
        [b, a],
      ]) {
        const depZone = zones.get(from);
        const arrZone = zones.get(to);
        if (!depZone || !arrZone) throw new Error(`Airport ${from} or ${to} is missing; run seed:reference`);
        for (const time of times) {
          const flightNumber = `DN${n++}`;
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
            ops.push({
              updateOne: {
                filter: { airlineId, flightNumber, departureDate: day },
                update: {
                  $setOnInsert: {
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
                  },
                },
                upsert: true,
              },
            });
          }
        }
      }
    }
    if (n > 300) throw new Error('Demo flight numbers overflowed DN200–DN299');
    const result = await Flights.bulkWrite(ops, { ordered: false });
    const filled = await Flights.bulkWrite(backfill, { ordered: false });
    console.log(
      `Demo flights: ${result.upsertedCount} added, ${ops.length - result.upsertedCount} already present ` +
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
