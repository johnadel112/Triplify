/**
 * Demo hotels in every country and territory, so hotel search finds stays
 * anywhere: two in each capital and three in each of ~170 well-known
 * destinations (Lake Como, Santorini, Bali, Kyoto…). Places come from
 * scripts/data/world-destinations.json (capitals from the mledoze/countries
 * dataset, ODbL; time zones from moment-timezone).
 *
 * Every hotel is fictional: generated names and addresses, photos from
 * frontend/public/images/hotels (credited in frontend/public/images/LICENSE.txt).
 * Each has six bookable rooms, offered from today for DAYS days.
 *
 * Re-running is safe: hotels are upserted on (name, city, country) and rooms on
 * (hotel, number); an existing hotel keeps its data and its rooms' offered
 * dates are extended. Demo hotels are the ones with no moderator whose photos
 * are the demo set.
 *
 *   npm run seed:demo-hotels               add or refresh the demo hotels
 *   npm run seed:demo-hotels -- --remove   delete demo hotels with no bookings, and their rooms
 */
import 'reflect-metadata';
import 'dotenv/config';
import { readFileSync } from 'fs';
import { join } from 'path';
import mongoose, { Types } from 'mongoose';
import moment from 'moment-timezone';
import { buildMongoConnectionUri, configureMongoDns } from '../src/config/mongodb-dns';
import { Hotel, HotelSchema } from '../src/hotels/hotel.schema';
import { Room, RoomSchema } from '../src/hotels/room.schema';
import { HotelBooking, HotelBookingSchema } from '../src/hotel-bookings/hotel-booking.schema';

const DAYS = 400;
const DEMO_IMAGES = /^\/images\/hotels\//;

interface Place {
  city: string;
  country: string;
  code: string;
  timeZone: string;
  kind: 'capital' | 'destination';
}

const PLACES: Place[] = JSON.parse(readFileSync(join(__dirname, 'data', 'world-destinations.json'), 'utf8'));

const NAME_FIRST = ['Aurora', 'Harbour', 'Olive', 'Cedar', 'Saffron', 'Lumen', 'Juniper', 'Marigold', 'Solace', 'Wren', 'Azure', 'Ember', 'Linden', 'Velvet', 'Amber', 'Calla', 'Driftwood', 'Larkspur'];
const NAME_KIND = ['House', 'Hotel', 'Residence', 'Suites', 'Lodge', 'Retreat', 'Inn', 'Court'];
const STREETS = ['Garden Street', 'Harbour Road', 'Old Town Lane', 'Riverside Walk', 'Market Square', 'Hillside Avenue', 'Palm Boulevard', 'Station Road', 'Cathedral Street', 'Lighthouse Way'];
const AMENITIES = ['Free Wi-Fi', 'Air conditioning', 'Breakfast available', '24-hour front desk', 'Restaurant', 'Bar', 'Fitness room', 'Spa', 'Outdoor pool', 'Airport transfer', 'Rooftop terrace', 'Laundry service', 'Family rooms', 'Non-smoking rooms'];
const ROOM_PHOTOS = Array.from({ length: 9 }, (_, i) => `/images/hotels/room-${String(i + 1).padStart(2, '0')}.jpg`);
const AREA_PHOTOS = Array.from({ length: 10 }, (_, i) => `/images/hotels/area-${String(i + 1).padStart(2, '0')}.jpg`);

/* [name, type, beds, max guests, price relative to the hotel's base] */
const ROOMS: [string, string, number, number, number][] = [
  ['Classic Double 101', 'Double', 1, 2, 1],
  ['Classic Double 102', 'Double', 1, 2, 1],
  ['Twin Room 103', 'Twin', 2, 2, 1.05],
  ['Deluxe King 201', 'Deluxe', 1, 2, 1.35],
  ['Family Room 202', 'Family', 2, 4, 1.6],
  ['Junior Suite 301', 'Suite', 1, 3, 2.1],
];

/** A small repeatable hash, so the same place always gets the same hotels. */
function hash(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h;
}
const pick = <T>(list: T[], seed: string) => list[hash(seed) % list.length];
const normalize = (value: string) => value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('en');

function hotelsFor(place: Place) {
  const count = place.kind === 'capital' ? 2 : 3;
  const used = new Set<string>();
  return Array.from({ length: count }, (_, i) => {
    const seed = `${place.city}|${place.country}|${i}`;
    let first = pick(NAME_FIRST, seed);
    while (used.has(first)) first = NAME_FIRST[(NAME_FIRST.indexOf(first) + 1) % NAME_FIRST.length];
    used.add(first);
    const stars = [3, 4, 5][(hash(seed + 'stars') + i) % 3];
    const base = { 3: 68, 4: 125, 5: 245 }[stars]! * (0.8 + (hash(seed + 'price') % 60) / 100);
    const amenities = AMENITIES.filter((_, k) => (hash(`${seed}|a${k}`) % 100) < 35 + stars * 8);
    const room = hash(seed + 'photos');
    return {
      hotel: {
        name: `${first} ${pick(NAME_KIND, seed + 'kind')} ${place.city}`,
        description:
          `A ${stars}-star stay in ${place.city}, ${place.country}, with ${amenities.length ? amenities.slice(0, 3).join(', ').toLowerCase() : 'friendly service'}. ` +
          'This is a demo hotel for trying out search and booking; it is not a real property.',
        city: place.city,
        country: place.country,
        address: `${1 + (hash(seed + 'no') % 180)} ${pick(STREETS, seed + 'street')}, ${place.city}`,
        starClass: stars,
        amenities,
        images: [AREA_PHOTOS[room % AREA_PHOTOS.length], ROOM_PHOTOS[room % ROOM_PHOTOS.length], ROOM_PHOTOS[(room + 4) % ROOM_PHOTOS.length]],
        active: true,
        verified: true,
        timeZone: place.timeZone,
        checkInTime: '15:00',
        checkOutTime: '11:00',
        cancellationTiers: [
          { daysBefore: 7, refundPercentage: 100 },
          { daysBefore: 2, refundPercentage: 50 },
        ],
      },
      base,
    };
  });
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
    const Hotels = mongoose.model(Hotel.name, HotelSchema);
    const Rooms = mongoose.model(Room.name, RoomSchema);
    const Bookings = mongoose.model(HotelBooking.name, HotelBookingSchema);
    const demo = { moderatorId: { $exists: false }, images: DEMO_IMAGES };

    if (process.argv.includes('--remove')) {
      const ids = (await Hotels.find(demo).select('_id').lean()).map((h) => h._id);
      const booked = new Set((await Bookings.distinct('hotelId', { hotelId: { $in: ids } })).map(String));
      const doomed = ids.filter((id) => !booked.has(String(id)));
      const rooms = await Rooms.deleteMany({ hotelId: { $in: doomed } });
      const hotels = await Hotels.deleteMany({ _id: { $in: doomed } });
      console.log(`Removed ${hotels.deletedCount} demo hotels and ${rooms.deletedCount} rooms (${booked.size} kept: they have bookings)`);
      return;
    }

    const plans = PLACES.flatMap((place) => hotelsFor(place));
    const hotelOps = plans.map(({ hotel }) => ({
      updateOne: {
        filter: { name: hotel.name, city: hotel.city, country: hotel.country },
        update: { $setOnInsert: hotel },
        upsert: true,
      },
    }));
    for (let i = 0; i < hotelOps.length; i += 500) await Hotels.bulkWrite(hotelOps.slice(i, i + 500), { ordered: false });

    const saved = await Hotels.find({ ...demo, $or: plans.map(({ hotel }) => ({ name: hotel.name, city: hotel.city })) })
      .select('_id name city country')
      .lean();
    const idOf = new Map(saved.map((h) => [`${h.name}|${h.city}|${h.country}`, h._id as Types.ObjectId]));

    // Offered from yesterday (UTC) so "today" is bookable in every time zone.
    const from = moment.utc().subtract(1, 'day').format('YYYY-MM-DD');
    const to = moment.utc().add(DAYS, 'days').format('YYYY-MM-DD');
    const roomOps = plans.flatMap(({ hotel, base }) => {
      const hotelId = idOf.get(`${hotel.name}|${hotel.city}|${hotel.country}`);
      if (!hotelId) return [];
      return ROOMS.map(([name, type, beds, maxOccupancy, factor]) => {
        const number = name.split(' ').pop()!;
        return {
          updateOne: {
            filter: { hotelId, numberKey: normalize(number) },
            update: {
              $setOnInsert: {
                hotelId,
                name,
                nameKey: normalize(name),
                number,
                numberKey: normalize(number),
                type,
                beds,
                maxOccupancy,
                pricePerNight: Math.round(base * factor),
                active: true,
                blocked: [],
              },
              $set: { availability: [{ from, to }] },
            },
            upsert: true,
          },
        };
      });
    });
    let rooms = 0;
    for (let i = 0; i < roomOps.length; i += 1000) {
      const r = await Rooms.bulkWrite(roomOps.slice(i, i + 1000), { ordered: false });
      rooms += r.upsertedCount;
    }
    const countries = new Set(PLACES.map((p) => p.country)).size;
    console.log(`${saved.length} demo hotels in ${PLACES.length} places across ${countries} countries and territories; ${rooms} new rooms, offered ${from} to ${to}`);
  } finally {
    await mongoose.disconnect();
  }
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
