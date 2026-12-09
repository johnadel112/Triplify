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
 * Every place also gets one of each STYLES property, so every search criterion
 * has matches: a 1-star hostel with dorms for up to 12, a 2-star guesthouse and
 * budget hotel, 3-star serviced apartments, a 4-star conference hotel whose
 * ten group rooms take 100+ guests in 10 rooms, and a 5-star resort with
 * villas and a penthouse for 10. Nightly prices run from about $15 to $5,000+.
 *
 * Every other city of 100,000+ people (scripts/data/world-cities.json, built
 * from GeoNames cities15000, CC BY 4.0, https://www.geonames.org) gets three
 * hotels and a budget hotel.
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
  kind: 'capital' | 'destination' | 'city';
}

const readPlaces = (file: string): Place[] => JSON.parse(readFileSync(join(__dirname, 'data', file), 'utf8'));
/* Capitals and destinations, then every other city of 100,000+ people (GeoNames, CC BY 4.0). */
const PLACES: Place[] = [...readPlaces('world-destinations.json'), ...readPlaces('world-cities.json')];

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

type RoomPlan = [string, string, number, number, number];

/** One property of each style in every place; append only, names are their identity. */
const STYLES: {
  kind: string;
  stars: number;
  base: number;
  blurb: string;
  amenities: string[];
  checkIn: string;
  checkOut: string;
  tiers: { daysBefore: number; refundPercentage: number }[];
  rooms: RoomPlan[];
}[] = [
  {
    kind: 'Hostel',
    stars: 1,
    base: 15,
    blurb: 'A sociable 1-star hostel with shared dorms and a few private rooms',
    amenities: ['Free Wi-Fi', 'Shared kitchen', 'Lockers', '24-hour front desk', 'Laundry service', 'Common lounge', 'Bar', 'Non-smoking rooms'],
    checkIn: '14:00',
    checkOut: '10:00',
    tiers: [{ daysBefore: 2, refundPercentage: 100 }],
    rooms: [
      ['4-Bed Dorm D01', 'Dorm', 4, 4, 3.4],
      ['6-Bed Dorm D02', 'Dorm', 6, 6, 4.8],
      ['8-Bed Dorm D03', 'Dorm', 8, 8, 6],
      ['10-Bed Dorm D04', 'Dorm', 10, 10, 7],
      ['12-Bed Dorm D05', 'Dorm', 12, 12, 7.8],
      ['12-Bed Dorm D06', 'Dorm', 12, 12, 7.8],
      ['Private Single P01', 'Single', 1, 1, 2],
      ['Private Double P02', 'Double', 1, 2, 2.8],
      ['Private Twin P03', 'Twin', 2, 2, 2.9],
      ['Private Family P04', 'Family', 3, 4, 4.2],
    ],
  },
  {
    kind: 'Guesthouse',
    stars: 2,
    base: 35,
    blurb: 'A small, family-run 2-star guesthouse with home-cooked breakfast',
    amenities: ['Free Wi-Fi', 'Breakfast included', 'Garden', 'Free parking', 'Pet friendly', 'Non-smoking rooms'],
    checkIn: '14:00',
    checkOut: '11:00',
    tiers: [{ daysBefore: 3, refundPercentage: 100 }, { daysBefore: 1, refundPercentage: 50 }],
    rooms: [
      ['Single Room 1', 'Single', 1, 1, 0.8],
      ['Double Room 2', 'Double', 1, 2, 1],
      ['Double Room 3', 'Double', 1, 2, 1],
      ['Twin Room 4', 'Twin', 2, 2, 1.05],
      ['Garden Triple 5', 'Triple', 2, 3, 1.4],
    ],
  },
  {
    kind: 'Budget Hotel',
    stars: 2,
    base: 42,
    blurb: 'A simple, good-value 2-star hotel close to transport',
    amenities: ['Free Wi-Fi', 'Air conditioning', '24-hour front desk', 'Breakfast available', 'Luggage storage', 'Non-smoking rooms'],
    checkIn: '14:00',
    checkOut: '11:00',
    tiers: [{ daysBefore: 1, refundPercentage: 100 }],
    rooms: [
      ['Economy Single 11', 'Single', 1, 1, 0.75],
      ['Economy Single 12', 'Single', 1, 1, 0.75],
      ['Standard Double 13', 'Double', 1, 2, 1],
      ['Standard Double 14', 'Double', 1, 2, 1],
      ['Standard Double 15', 'Double', 1, 2, 1],
      ['Standard Twin 16', 'Twin', 2, 2, 1.05],
      ['Standard Twin 17', 'Twin', 2, 2, 1.05],
      ['Triple Room 18', 'Triple', 3, 3, 1.35],
      ['Quad Room 19', 'Quad', 4, 4, 1.6],
      ['Family Room 20', 'Family', 3, 5, 1.9],
    ],
  },
  {
    kind: 'Serviced Apartments',
    stars: 3,
    base: 85,
    blurb: 'Self-catering 3-star apartments with full kitchens, made for longer and family stays',
    amenities: ['Free Wi-Fi', 'Kitchen', 'Washing machine', 'Air conditioning', 'Family rooms', 'Free parking', 'Wheelchair accessible', 'Laundry service'],
    checkIn: '16:00',
    checkOut: '10:00',
    tiers: [{ daysBefore: 14, refundPercentage: 100 }, { daysBefore: 5, refundPercentage: 50 }],
    rooms: [
      ['Studio A1', 'Studio', 1, 2, 1],
      ['Studio A2', 'Studio', 1, 2, 1],
      ['One-Bedroom Apartment B1', 'Apartment', 2, 3, 1.35],
      ['One-Bedroom Apartment B2', 'Apartment', 2, 3, 1.35],
      ['Two-Bedroom Apartment C1', 'Apartment', 3, 5, 1.9],
      ['Two-Bedroom Apartment C2', 'Apartment', 3, 5, 1.9],
      ['Three-Bedroom Apartment D1', 'Apartment', 4, 7, 2.6],
      ['Penthouse Apartment PH', 'Penthouse', 5, 8, 3.4],
    ],
  },
  {
    kind: 'Conference Hotel',
    stars: 4,
    base: 140,
    blurb: 'A 4-star business and conference hotel with group rooms for teams, tours and events',
    amenities: ['Free Wi-Fi', 'Meeting rooms', 'Business centre', 'Restaurant', 'Bar', 'Fitness room', 'Airport transfer', 'Free parking', 'Electric vehicle charging', 'Wheelchair accessible', '24-hour front desk'],
    checkIn: '15:00',
    checkOut: '12:00',
    tiers: [{ daysBefore: 7, refundPercentage: 100 }, { daysBefore: 2, refundPercentage: 50 }],
    rooms: [
      ['Business Double 401', 'Double', 1, 2, 1],
      ['Business Double 402', 'Double', 1, 2, 1],
      ['Business Double 403', 'Double', 1, 2, 1],
      ['Business Twin 404', 'Twin', 2, 2, 1.05],
      ['Business Twin 405', 'Twin', 2, 2, 1.05],
      ['Executive King 501', 'Deluxe', 1, 2, 1.45],
      ['Executive Suite 502', 'Suite', 2, 4, 2.3],
      ...Array.from({ length: 10 }, (_, i): RoomPlan => [`Group Room G${String(i + 1).padStart(2, '0')}`, 'Group', 8, 12, 3.6]),
    ],
  },
  {
    kind: 'Resort & Spa',
    stars: 5,
    base: 400,
    blurb: 'A 5-star luxury resort and spa with private villas and butler service',
    amenities: ['Free Wi-Fi', 'Spa', 'Outdoor pool', 'Indoor pool', 'Hot tub', 'Beach access', 'Kids club', 'Fine dining', 'Bar', 'Fitness room', 'Butler service', 'Airport transfer', 'Rooftop terrace', 'Room service', 'Valet parking'],
    checkIn: '15:00',
    checkOut: '12:00',
    tiers: [{ daysBefore: 30, refundPercentage: 100 }, { daysBefore: 14, refundPercentage: 50 }, { daysBefore: 7, refundPercentage: 25 }],
    rooms: [
      ['Deluxe King 1001', 'Deluxe', 1, 2, 1],
      ['Deluxe King 1002', 'Deluxe', 1, 2, 1],
      ['Deluxe Twin 1003', 'Twin', 2, 2, 1],
      ['Premier View King 1101', 'Deluxe', 1, 2, 1.3],
      ['Executive Suite 1201', 'Suite', 1, 3, 1.9],
      ['Family Suite 1202', 'Family', 3, 5, 2.4],
      ['Pool Villa V1', 'Villa', 1, 2, 3.2],
      ['Two-Bedroom Villa V2', 'Villa', 3, 6, 4.2],
      ['Presidential Suite 1501', 'Suite', 4, 8, 7.5],
      ['Royal Penthouse 1601', 'Penthouse', 5, 10, 12],
    ],
  },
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
      rooms: ROOMS,
    };
  });
}

function stylesFor(place: Place, kinds?: string[]) {
  return STYLES.filter((style) => !kinds || kinds.includes(style.kind)).map((style) => {
    const seed = `${place.city}|${place.country}|${style.kind}`;
    const base = style.base * (0.8 + (hash(seed + 'price') % 60) / 100);
    const photo = hash(seed + 'photos');
    const amenities = style.amenities.filter((a, k) => k < 3 || hash(`${seed}|a${k}`) % 100 < 75);
    return {
      hotel: {
        name: `${pick(NAME_FIRST, seed)} ${style.kind} ${place.city}`,
        description:
          `${style.blurb} in ${place.city}, ${place.country}. ` +
          'This is a demo property for trying out search and booking; it is not a real property.',
        city: place.city,
        country: place.country,
        address: `${1 + (hash(seed + 'no') % 240)} ${pick(STREETS, seed + 'street')}, ${place.city}`,
        starClass: style.stars,
        amenities,
        images: [AREA_PHOTOS[photo % AREA_PHOTOS.length], ROOM_PHOTOS[photo % ROOM_PHOTOS.length], ROOM_PHOTOS[(photo + 4) % ROOM_PHOTOS.length]],
        active: true,
        verified: true,
        timeZone: place.timeZone,
        checkInTime: style.checkIn,
        checkOutTime: style.checkOut,
        cancellationTiers: style.tiers,
      },
      base,
      rooms: style.rooms,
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

    // Cities get three hotels and a budget hotel; capitals and destinations get every style.
    const plans = PLACES.flatMap((place) => [
      ...hotelsFor(place),
      ...stylesFor(place, place.kind === 'city' ? ['Budget Hotel'] : undefined),
    ]);
    const hotelOps = plans.map(({ hotel }) => ({
      updateOne: {
        filter: { name: hotel.name, city: hotel.city, country: hotel.country },
        update: { $setOnInsert: hotel },
        upsert: true,
      },
    }));
    for (let i = 0; i < hotelOps.length; i += 500) await Hotels.bulkWrite(hotelOps.slice(i, i + 500), { ordered: false });

    const saved = await Hotels.find(demo)
      .select('_id name city country')
      .lean();
    const idOf = new Map(saved.map((h) => [`${h.name}|${h.city}|${h.country}`, h._id as Types.ObjectId]));

    // Offered from yesterday (UTC) so "today" is bookable in every time zone.
    const from = moment.utc().subtract(1, 'day').format('YYYY-MM-DD');
    const to = moment.utc().add(DAYS, 'days').format('YYYY-MM-DD');
    const roomOps = plans.flatMap(({ hotel, base, rooms: roomPlans }) => {
      const hotelId = idOf.get(`${hotel.name}|${hotel.city}|${hotel.country}`);
      if (!hotelId) return [];
      return roomPlans.map(([name, type, beds, maxOccupancy, factor]) => {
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
