/**
 * Evaluation seed: builds every row of the evaluation SEED LIST for one evaluation date D.
 *
 *   npm run seed:eval -- --date 2026-12-14             wipe the seed data, then create all of it for D
 *   npm run seed:eval -- --reapply                     re-create U4 lock, S1 idle session, HOLD-F5 (run right before each slot)
 *   npm run seed:eval -- --reapply u4                  only one of them: u4 | s1 | hold-f5
 *   npm run seed:eval -- --check                       verify every row and print the "Ready?" column
 *   npm run seed:eval -- --wipe                        remove all seed data (and the live-created NEW-MOD / AL3 / H3 / registration)
 *
 * A full run IS the restore: "Yes - restore" rows are rebuilt from scratch with the same ids.
 * Run it from backend/ (media files go to backend/uploads unless MEDIA_STORAGE=cloudinary).
 *
 * Environment (backend/.env):
 *   MONGODB_URI (+ MONGODB_DNS_SERVERS / MONGODB_DIRECT_HOSTS / MONGODB_REPLICA_SET)  required
 *   STRIPE_SECRET_KEY  sk_test_… required; every Confirmed booking is a real, confirmed test PaymentIntent
 *   JWT_ACCESS_SECRET  needed to print the S1 cookie
 *   SEED_PASSWORD      password of every seeded account except the admin (default Triplify2026!)
 *   SEED_EMAIL_DOMAIN  e-mail domain of seeded accounts (default triplify.test)
 *   SEED_SECOND_CITY / SEED_SECOND_AIRPORT  the official Luxor city id and airport (default luxor / LXR)
 *   ADMIN_SEED_EMAIL / ADMIN_SEED_PASSWORD / ADMIN_SEED_NAME  A1 (an existing admin with that e-mail is kept as is)
 *
 * Every seeded document has a deterministic id derived from its seed id, so the ids printed on the
 * evaluation card stay the same across restores. Nothing outside the seed (reference data, demo
 * flights/hotels, other users) is touched.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import 'reflect-metadata';
import 'dotenv/config';
import { createHash, randomBytes } from 'crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { deflateSync } from 'zlib';
import mongoose, { Model, Schema, Types } from 'mongoose';
import moment from 'moment-timezone';
import { hash } from 'bcryptjs';
import Stripe from 'stripe';
import { JwtService } from '@nestjs/jwt';
import { buildMongoConnectionUri, configureMongoDns } from '../src/config/mongodb-dns';
import { AccountStatus, UserRole } from '../src/common/domain';
import { User, UserSchema } from '../src/users/user.schema';
import { Session, SessionSchema } from '../src/auth/session.schema';
import { AirlineProfile, AirlineProfileSchema, Flight, FlightSchema } from '../src/flights/flights.schema';
import { FlightBooking, FlightBookingSchema } from '../src/flight-bookings/flight-booking.schema';
import { fareBreakdown } from '../src/flight-bookings/passenger-rules';
import { Hotel, HotelSchema } from '../src/hotels/hotel.schema';
import { Room, RoomSchema } from '../src/hotels/room.schema';
import {
  HotelBooking, HotelBookingSchema, RoomNightLock, RoomNightLockSchema,
} from '../src/hotel-bookings/hotel-booking.schema';
import { Review, ReviewSchema } from '../src/hotel-bookings/review.schema';
import { HotelBookingStatus } from '../src/hotel-bookings/hotel-bookings.constants';
import { stayNights, zonedDateTimeToUtc } from '../src/hotel-bookings/stay-dates';
import {
  Payment, PaymentSchema, PolicyAcceptance, PolicyAcceptanceSchema, Refund, RefundSchema,
} from '../src/payments/payments.schema';
import { BookingType, PaymentStatus, PLATFORM_CURRENCY, RefundStatus } from '../src/payments/payments.constants';
import {
  BudgetCategory, Itinerary, ItinerarySchema, TransportType,
} from '../src/itineraries/itineraries.schema';
import { BlogPost, BlogPostSchema, BlogPostStatus } from '../src/blog/blog-post.schema';
import { BlogComment, BlogCommentSchema, PostLike, PostLikeSchema } from '../src/blog/blog.schema';
import { Report, ReportSchema, ReportStatus, ReportTargetType } from '../src/reports/reports.schema';
import { AuditLog, AuditSchema } from '../src/audit/audit.schema';
import { Notification, NotificationSchema, NotificationType } from '../src/notifications/notifications.schema';
import { Airport, AirportSchema, City, CitySchema, Country, CountrySchema, Currency, CurrencySchema } from '../src/reference-data/reference.schema';
import { Favourite, FavouriteSchema } from '../src/bonus/bonus.schema';
import { removeImage, storeImages } from '../src/common/media';

// ------------------------------------------------------------------ configuration

const TZ = 'Africa/Cairo';
const CUR = PLATFORM_CURRENCY;
const DOMAIN = (process.env.SEED_EMAIL_DOMAIN || 'triplify.test').trim().toLowerCase();
const PASSWORD = process.env.SEED_PASSWORD || 'Triplify2026!';
const SECOND_CITY = (process.env.SEED_SECOND_CITY || 'luxor').trim().toLowerCase();
const SECOND_AIRPORT = (process.env.SEED_SECOND_AIRPORT || 'LXR').trim().toUpperCase();
const OUT_DIR = join(process.cwd(), 'seed-output');
const JPG_DIR = join(__dirname, '..', '..', 'frontend', 'public', 'images', 'hotels');
const NOW = new Date();

/** Values the TA types in live; NOT seeded, removed again by every restore/wipe. */
const LIVE = {
  newModEmail: `new.moderator@${DOMAIN}`,
  newModPassword: 'TempMod2026!',
  registrationEmail: `new.traveler@${DOMAIN}`,
  registrationPassword: 'NewTraveler2026!',
  al3: { name: 'Evaluation Air Three', code: 'Q3', logo: 'test-files/airline-logo.png' },
  h3: { name: 'Evaluation Pyramids Hotel', address: '12 Al Haram Street, Giza', city: 'Cairo', photo: 'test-files/hotel-photo.jpg' },
};

// ------------------------------------------------------------------ helpers

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
/** Deterministic ObjectId for a seed id, stable across restores. */
const oid = (key: string) => new Types.ObjectId(sha(`triplify-eval-seed:${key}`).slice(0, 24));
const uuidFor = (key: string) => {
  const h = sha(`triplify-eval-media:${key}`);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
};
/** Same deterministic payment key as PaymentsService.createPayment. */
const paymentIdFor = (type: BookingType, bookingId: Types.ObjectId) =>
  new Types.ObjectId(sha(`${type}:${bookingId.toHexString()}`).slice(0, 24));
const REF = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const flightRef = () => Array.from(randomBytes(8), (b) => REF[b % REF.length]).join('');
const hotelRef = () => `HTL-${Array.from(randomBytes(8), (b) => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[b % 31]).join('')}`;
const minutes = (n: number) => n * 60 * 1000;

let D = '';
const day = (n: number) => moment.tz(D, 'YYYY-MM-DD', TZ).add(n, 'days').format('YYYY-MM-DD');
const atZone = (n: number, time: string, zone: string) =>
  moment.tz(`${day(n)} ${time}`, 'YYYY-MM-DD HH:mm', zone).toDate();
const at = (n: number, time = '10:00') => atZone(n, time, TZ);
/** A moment relative to D that must already be in the past when the seed runs. */
const past = (n: number, time = '10:00') => {
  const t = at(n, time);
  const cap = new Date(NOW.getTime() - minutes(60));
  return t < cap ? t : cap;
};
const fmtLocal = (d: Date, zone: string) => moment(d).tz(zone).format('YYYY-MM-DD HH:mm z (Z)');

function log(msg: string) {
  console.log(msg);
}

// ------------------------------------------------------------------ models

const model = (name: string, schema: Schema): Model<any> =>
  (mongoose.models[name] as Model<any>) ?? mongoose.model(name, schema);
const M = {
  User: model(User.name, UserSchema),
  Session: model(Session.name, SessionSchema),
  Airline: model(AirlineProfile.name, AirlineProfileSchema),
  Flight: model(Flight.name, FlightSchema),
  FlightBooking: model(FlightBooking.name, FlightBookingSchema),
  Hotel: model(Hotel.name, HotelSchema),
  Room: model(Room.name, RoomSchema),
  HotelBooking: model(HotelBooking.name, HotelBookingSchema),
  Lock: model(RoomNightLock.name, RoomNightLockSchema),
  Review: model(Review.name, ReviewSchema),
  Payment: model(Payment.name, PaymentSchema),
  Policy: model(PolicyAcceptance.name, PolicyAcceptanceSchema),
  Refund: model(Refund.name, RefundSchema),
  Itinerary: model(Itinerary.name, ItinerarySchema),
  Post: model(BlogPost.name, BlogPostSchema),
  Comment: model(BlogComment.name, BlogCommentSchema),
  Like: model(PostLike.name, PostLikeSchema),
  Report: model(Report.name, ReportSchema),
  Audit: model(AuditLog.name, AuditSchema),
  Notification: model(Notification.name, NotificationSchema),
  City: model(City.name, CitySchema),
  Airport: model(Airport.name, AirportSchema),
  Country: model(Country.name, CountrySchema),
  Currency: model(Currency.name, CurrencySchema),
  Favourite: model(Favourite.name, FavouriteSchema),
};
/** Lean reads typed loosely: the seed works with plain objects of many schemas. */
const get = (m: Model<any>, id: Types.ObjectId, select?: string): Promise<any> =>
  (select ? m.findById(id).select(select) : m.findById(id)).lean().exec() as Promise<any>;
const getOne = (m: Model<any>, filter: Record<string, any>): Promise<any> => m.findOne(filter).lean().exec() as Promise<any>;
const meta = () => mongoose.connection.collection<{ _id: string } & Record<string, any>>('seed_meta');

/**
 * Validates a document against the application schema, then writes it as-is (explicit
 * createdAt/updatedAt are kept, which Model.create would overwrite).
 */
async function put(m: Model<any>, doc: Record<string, any>) {
  const d = new m(doc);
  await d.validate();
  const o = d.toObject({ depopulate: true }) as Record<string, any>;
  if (m.schema.get('timestamps')) {
    o.createdAt = doc.createdAt ?? o.createdAt ?? NOW;
    o.updatedAt = doc.updatedAt ?? o.createdAt;
  }
  if (m.schema.get('versionKey') !== false) o.__v = o.__v ?? 0;
  await m.collection.replaceOne({ _id: o._id }, o, { upsert: true });
  return o;
}

// ------------------------------------------------------------------ images

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf: Buffer) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
/** A real PNG (gradient in one hue), so uploads pass the magic-byte check. */
function png(width: number, height: number, [r, g, b]: [number, number, number]) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    const row = y * (width * 3 + 1);
    raw[row] = 0;
    for (let x = 0; x < width; x++) {
      const t = 0.45 + 0.55 * ((x + y) / (width + height));
      raw[row + 1 + x * 3] = Math.round(r * t);
      raw[row + 2 + x * 3] = Math.round(g * t);
      raw[row + 3 + x * 3] = Math.round(b * t);
    }
  }
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
/** One of the licensed demo JPGs from frontend/public/images/hotels, or a PNG when unavailable. */
function photo(name: string, hue: [number, number, number]): { data: Buffer; ext: '.jpg' | '.png' } {
  const path = join(JPG_DIR, name);
  if (existsSync(path)) return { data: readFileSync(path), ext: '.jpg' };
  return { data: png(480, 320, hue), ext: '.png' };
}
async function storeSeedImage(folder: string, key: string, img: { data: Buffer; ext: '.jpg' | '.png' }) {
  const filename = `${uuidFor(key)}${img.ext}`;
  await removeImage(folder, filename).catch(() => undefined);
  await storeImages(folder, [{ filename, data: img.data }]);
  return { filename, size: img.data.length, mimeType: img.ext === '.png' ? 'image/png' : 'image/jpeg' };
}

// ------------------------------------------------------------------ Stripe

let stripe: Stripe;
const runId = randomBytes(4).toString('hex');

async function confirmedIntent(key: string, amount: number, metadata: Record<string, string>) {
  const intent = await stripe.paymentIntents.create(
    {
      amount: Math.round(amount * 100),
      currency: CUR.toLowerCase(),
      payment_method: 'pm_card_visa',
      automatic_payment_methods: { enabled: true, allow_redirects: 'never' },
      confirm: true,
      description: `Triplify evaluation seed ${key}`,
      metadata: { ...metadata, seed: key },
    },
    { idempotencyKey: `triplify-seed:${runId}:${key}` },
  );
  if (intent.status !== 'succeeded') throw new Error(`Stripe PaymentIntent for ${key} is ${intent.status}`);
  return intent;
}

interface PaidOptions {
  key: string;
  type: BookingType;
  bookingId: Types.ObjectId;
  userId: Types.ObjectId;
  amount: number;
  acceptedAt: Date;
  policySnapshot: Record<string, unknown>;
  refund?: { amount: number; percentage: number; at: Date };
}
/** Real confirmed test PaymentIntent + policy acceptance + payment (+ real refund) records. */
async function paid(o: PaidOptions) {
  const metadata = { bookingId: o.bookingId.toHexString(), bookingType: o.type, userId: o.userId.toHexString() };
  await put(M.Policy, {
    _id: oid(`${o.key}:policy`), bookingId: metadata.bookingId, bookingType: o.type, userId: o.userId,
    accepted: true, acceptedAt: o.acceptedAt, snapshotPolicies: o.policySnapshot, createdAt: o.acceptedAt,
  });
  const intent = await confirmedIntent(o.key, o.amount, metadata);
  const paymentId = paymentIdFor(o.type, o.bookingId);
  let status = PaymentStatus.SUCCEEDED;
  let refundDoc: Record<string, any> | undefined;
  if (o.refund) {
    const refund = await stripe.refunds.create(
      { payment_intent: intent.id, amount: Math.round(o.refund.amount * 100) },
      { idempotencyKey: `triplify-seed:${runId}:${o.key}:refund` },
    );
    status = Math.round(o.refund.amount * 100) === Math.round(o.amount * 100)
      ? PaymentStatus.REFUNDED : PaymentStatus.PARTIALLY_REFUNDED;
    refundDoc = await put(M.Refund, {
      _id: paymentId, paymentId: paymentId.toHexString(), bookingId: metadata.bookingId, bookingType: o.type,
      userId: o.userId, amount: o.refund.amount, currency: CUR, stripeRefundId: refund.id, settled: true,
      reason: 'USER_CANCELLATION', refundPercentage: o.refund.percentage,
      status: refund.status === 'succeeded' ? RefundStatus.SUCCEEDED : RefundStatus.PENDING, createdAt: o.refund.at,
    });
  }
  await put(M.Payment, {
    _id: paymentId, bookingId: metadata.bookingId, bookingType: o.type, userId: o.userId, amount: o.amount,
    currency: CUR, stripePaymentIntentId: intent.id, stripeClientSecret: intent.client_secret ?? 'none',
    status, policyAccepted: true, policyAcceptedAt: o.acceptedAt,
    transactionId: typeof intent.latest_charge === 'string' ? intent.latest_charge : intent.id,
    createdAt: o.acceptedAt,
  });
  return { paymentId, intentId: intent.id, refundId: refundDoc?._id as Types.ObjectId | undefined, stripeRefundId: refundDoc?.stripeRefundId as string | undefined };
}

/** A test PaymentIntent that was started and then cancelled (expired holds, FB7 / HB3). */
async function cancelledIntent(key: string, type: BookingType, bookingId: Types.ObjectId, userId: Types.ObjectId, amount: number, at: Date) {
  const metadata = { bookingId: bookingId.toHexString(), bookingType: type, userId: userId.toHexString(), seed: key };
  const intent = await stripe.paymentIntents.create(
    { amount: Math.round(amount * 100), currency: CUR.toLowerCase(), automatic_payment_methods: { enabled: true, allow_redirects: 'never' }, metadata, description: `Triplify evaluation seed ${key}` },
    { idempotencyKey: `triplify-seed:${runId}:${key}` },
  );
  const cancelled = await stripe.paymentIntents.cancel(intent.id, { cancellation_reason: 'abandoned' });
  await put(M.Payment, {
    _id: paymentIdFor(type, bookingId), bookingId: metadata.bookingId, bookingType: type, userId, amount, currency: CUR,
    stripePaymentIntentId: cancelled.id, stripeClientSecret: cancelled.client_secret ?? 'none', status: PaymentStatus.FAILED,
    policyAccepted: true, policyAcceptedAt: at, errorMessage: 'Hold expired; PaymentIntent cancelled', createdAt: at,
  });
  return cancelled.id;
}

// ------------------------------------------------------------------ seed data definitions

type UserKey = string;
interface SeedUser { key: UserKey; name: string; local: string; role: UserRole; status?: AccountStatus; provider?: string }
const USERS: SeedUser[] = [
  { key: 'U1', name: 'Mariam Hassan', local: 'u1.traveler', role: UserRole.USER },
  { key: 'U2', name: 'Omar Farouk', local: 'u2.traveler', role: UserRole.USER },
  { key: 'U3', name: 'Salma Adel', local: 'u3.suspended', role: UserRole.USER, status: AccountStatus.SUSPENDED },
  { key: 'U4', name: 'Karim Nabil', local: 'u4.locked', role: UserRole.USER },
  { key: 'U5', name: 'Nour Samir', local: 'u5.disposable', role: UserRole.USER },
  { key: 'U6', name: 'Youssef Tarek', local: 'u6.suspend', role: UserRole.USER },
  { key: 'U7', name: 'Laila Mostafa', local: 'u7.reset', role: UserRole.USER },
  { key: 'M1', name: 'Hany Aziz', local: 'm1.airline', role: UserRole.AIRLINE_MODERATOR, provider: 'AL1' },
  { key: 'M2', name: 'Rana Fouad', local: 'm2.airline', role: UserRole.AIRLINE_MODERATOR, provider: 'AL2' },
  { key: 'M3', name: 'Tamer Said', local: 'm3.hotel', role: UserRole.HOTEL_MODERATOR, provider: 'H1' },
  { key: 'M4', name: 'Dina Magdy', local: 'm4.hotel', role: UserRole.HOTEL_MODERATOR, provider: 'H2' },
  { key: 'M5', name: 'Sherif Lotfy', local: 'm5.airline', role: UserRole.AIRLINE_MODERATOR, provider: 'AL4' },
  // Community accounts: the seed list needs 11 different blog authors (P4-P14) and 11+ reviewers (RV1).
  ...['Ahmed Kamal', 'Yara Wael', 'Mostafa Gamal', 'Hana Ezzat', 'Ziad Sobhy', 'Farida Nasser', 'Khaled Ramy', 'Mona Sherif', 'Adham Reda', 'Jana Hesham']
    .map((name, i): SeedUser => ({ key: `X${i + 1}`, name, local: `x${String(i + 1).padStart(2, '0')}.community`, role: UserRole.USER })),
];
const email = (u: SeedUser) => `${u.local}@${DOMAIN}`;
const userById = new Map<string, SeedUser>(USERS.map((u) => [u.key, u]));
let ADMIN_ID: Types.ObjectId;

const TIERS = [
  { daysBefore: 7, refundPercentage: 100 },
  { daysBefore: 3, refundPercentage: 50 },
  { daysBefore: 1, refundPercentage: 20 },
];
const AIRLINES = [
  { key: 'AL1', name: 'Evaluation Air One', code: 'Q1', mod: 'M1', bag: { extraBagPrice: 200, maxExtraBagsPerPassenger: 2 }, hue: [20, 90, 200] as [number, number, number] },
  { key: 'AL2', name: 'Evaluation Air Two', code: 'Q2', mod: 'M2', bag: { extraBagPrice: 150, maxExtraBagsPerPassenger: 1 }, hue: [200, 120, 20] as [number, number, number] },
  { key: 'AL4', name: 'Evaluation Air Four', code: 'Q4', mod: 'M5', bag: { extraBagPrice: 180, maxExtraBagsPerPassenger: 2 }, hue: [40, 160, 90] as [number, number, number] },
];

interface FlightSpec {
  key: string; airline: string; number: string; from: string; to: string; day: number; time: string;
  minutes: number; economy: number; business: number; status?: string; booked?: boolean;
  /** Seat-map capacity per cabin (BON-CHG seat selection); the map is sized as it was before any booking. */
  seatMap?: { economy: number; business: number };
}
/** Seat labels: Business rows 1.. (A C D F), Economy rows 10.. (A-F); unique across cabins. */
function seatLabels(cabin: 'economy' | 'business', count: number) {
  const letters = cabin === 'business' ? ['A', 'C', 'D', 'F'] : ['A', 'B', 'C', 'D', 'E', 'F'];
  const first = cabin === 'business' ? 1 : 10;
  return Array.from({ length: count }, (_, i) => `${first + Math.floor(i / letters.length)}${letters[i % letters.length]}`);
}
let FLIGHTS: FlightSpec[] = [];
function flightSpecs(): FlightSpec[] {
  const L = SECOND_AIRPORT;
  return [
    { key: 'F1', airline: 'AL1', number: 'Q1101', from: 'CAI', to: L, day: 5, time: '09:00', minutes: 65, economy: 30, business: 8 },
    { key: 'F2', airline: 'AL1', number: 'Q1102', from: L, to: 'CAI', day: 9, time: '19:00', minutes: 65, economy: 30, business: 8, booked: true },
    { key: 'F3', airline: 'AL1', number: 'Q1103', from: 'CAI', to: 'LHR', day: 12, time: '10:30', minutes: 320, economy: 1, business: 4 },
    { key: 'F4', airline: 'AL1', number: 'Q1104', from: 'CAI', to: 'RUH', day: 5, time: '14:00', minutes: 145, economy: 28, business: 8, booked: true },
    { key: 'F5', airline: 'AL1', number: 'Q1105', from: 'CAI', to: 'CDG', day: 14, time: '08:45', minutes: 290, economy: 29, business: 8, booked: true },
    { key: 'F6', airline: 'AL1', number: 'Q1106', from: 'CAI', to: 'RUH', day: -10, time: '11:00', minutes: 145, economy: 29, business: 8, status: 'DEPARTED', booked: true },
    { key: 'F7', airline: 'AL1', number: 'Q1107', from: 'CAI', to: 'FRA', day: 6, time: '23:30', minutes: 265, economy: 30, business: 8 },
    { key: 'F8', airline: 'AL2', number: 'Q2201', from: 'RUH', to: 'CAI', day: 7, time: '16:00', minutes: 145, economy: 30, business: 8 },
    { key: 'F9', airline: 'AL4', number: 'Q4401', from: 'CAI', to: 'LHR', day: 8, time: '13:00', minutes: 320, economy: 29, business: 8, booked: true },
    { key: 'F10', airline: 'AL2', number: 'Q2210', from: 'RUH', to: 'CAI', day: 5, time: '07:00', minutes: 145, economy: 30, business: 8 },
    { key: 'F11', airline: 'AL2', number: 'Q2211', from: 'CAI', to: 'RUH', day: 8, time: '18:00', minutes: 145, economy: 30, business: 8 },
    // BON-CHG: FB8 (U2) is on F12; F13 is the same airline, route, cabin and fare one day later.
    { key: 'F12', airline: 'AL1', number: 'Q1108', from: 'CAI', to: 'FRA', day: 15, time: '10:00', minutes: 265, economy: 29, business: 8, booked: true, seatMap: { economy: 30, business: 8 } },
    { key: 'F13', airline: 'AL1', number: 'Q1109', from: 'CAI', to: 'FRA', day: 16, time: '10:00', minutes: 265, economy: 30, business: 8, seatMap: { economy: 30, business: 8 } },
  ];
}
const FARE = { economy: 1000, business: 2000 };

const HOTEL_TIME = { checkIn: '14:00', checkOut: '12:00' };
interface RoomSpec { key: string; hotel: string; number: string; name: string; type: string; beds: number; occ: number; price: number; blocked?: [number, number] }
const ROOMS: RoomSpec[] = [
  { key: 'R1', hotel: 'H1', number: '101', name: 'Deluxe Double 101', type: 'Double', beds: 1, occ: 2, price: 1000 },
  { key: 'R2', hotel: 'H1', number: '102', name: 'Nile View King 102', type: 'Deluxe', beds: 1, occ: 2, price: 1500 },
  { key: 'R3', hotel: 'H1', number: '103', name: 'Superior Twin 103', type: 'Twin', beds: 2, occ: 2, price: 1200 },
  { key: 'R4', hotel: 'H1', number: '104', name: 'Classic Double 104', type: 'Double', beds: 1, occ: 2, price: 1100 },
  { key: 'R5', hotel: 'H1', number: '105', name: 'Courtyard Double 105', type: 'Double', beds: 1, occ: 2, price: 1000, blocked: [5, 9] },
  { key: 'R6', hotel: 'H1', number: '106', name: 'Garden Suite 106', type: 'Suite', beds: 1, occ: 2, price: 2000 },
  { key: 'R7', hotel: 'H1', number: '107', name: 'Executive Suite 107', type: 'Suite', beds: 1, occ: 2, price: 2000 },
  { key: 'R8', hotel: 'H1', number: '108', name: 'Standard Double 108', type: 'Double', beds: 1, occ: 2, price: 900 },
  { key: 'H2R1', hotel: 'H2', number: '201', name: 'Garden Double 201', type: 'Double', beds: 1, occ: 2, price: 800 },
  { key: 'H2R2', hotel: 'H2', number: '202', name: 'Garden Twin 202', type: 'Twin', beds: 2, occ: 2, price: 800 },
  { key: 'H4R1', hotel: 'H4', number: '11', name: 'Temple View Double 11', type: 'Double', beds: 1, occ: 2, price: 950 },
  { key: 'H4R2', hotel: 'H4', number: '12', name: 'Temple View Twin 12', type: 'Twin', beds: 2, occ: 2, price: 950 },
];

// Reference rows resolved at runtime (official ids; never invented).
const REFS: { cairo?: any; second?: any; egypt?: any; secondCountry?: any; zones: Map<string, string> } = { zones: new Map() };

// ------------------------------------------------------------------ connection & preflight

async function connect() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is required');
  configureMongoDns(process.env.MONGODB_DNS_SERVERS);
  await mongoose.connect(
    buildMongoConnectionUri(uri, process.env.MONGODB_DIRECT_HOSTS, process.env.MONGODB_REPLICA_SET),
    { autoIndex: false },
  );
}

async function loadReferences(strict: boolean) {
  REFS.cairo = await getOne(M.City, { code: 'cairo' });
  REFS.second = await getOne(M.City, { $or: [{ code: SECOND_CITY }, { name: new RegExp(`^${SECOND_CITY.replace(/[^a-z_ ]/gi, '')}$`, 'i') }] });
  REFS.egypt = await getOne(M.Country, { code: 'EG' });
  for (const a of await M.Airport.find().select('iataCode timeZone city').lean()) REFS.zones.set(a.iataCode, a.timeZone);
  const problems: string[] = [];
  if (!REFS.cairo) problems.push('city "cairo"');
  if (!REFS.second) problems.push(`city "${SECOND_CITY}"`);
  if (!REFS.egypt) problems.push('country "EG"');
  for (const code of ['CAI', SECOND_AIRPORT, 'RUH', 'LHR', 'CDG', 'FRA'])
    if (!REFS.zones.has(code)) problems.push(`airport ${code}`);
  if (!(await M.Currency.exists({ code: CUR }))) problems.push(`currency ${CUR}`);
  if (problems.length && strict)
    throw new Error(
      `Reference data is missing ${problems.join(', ')}. The seed never invents cities or airports: import the official ` +
        'datasets first (npm run seed:reference). If your official dataset has no Luxor/LXR, choose another official city, ' +
        'e.g. SEED_SECOND_CITY=dubai SEED_SECOND_AIRPORT=DXB.',
    );
  if (REFS.second) REFS.secondCountry = await getOne(M.Country, { code: REFS.second.country });
  if (['CAI', 'RUH', 'LHR', 'CDG', 'FRA'].includes(SECOND_AIRPORT))
    throw new Error(`SEED_SECOND_AIRPORT=${SECOND_AIRPORT} is used by other seed flights; pick another official airport`);
  FLIGHTS = flightSpecs();
  return problems;
}

function preflightStripe() {
  const key = process.env.STRIPE_SECRET_KEY ?? '';
  if (!key.startsWith('sk_test_')) throw new Error('STRIPE_SECRET_KEY must be a Stripe TEST key (sk_test_…)');
  stripe = new Stripe(key);
}

function parseDate(value: string | undefined) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !moment.tz(value, 'YYYY-MM-DD', true, TZ).isValid())
    throw new Error('--date YYYY-MM-DD is required (the evaluation date D, Cairo time)');
  return value;
}

// ------------------------------------------------------------------ wipe

async function seedIds() {
  const userIds = USERS.map((u) => oid(u.key));
  // Only the seed's own ids and the two prepared live e-mails: never a whole e-mail domain.
  const liveUsers = await M.User.find({
    email: { $in: [LIVE.newModEmail, LIVE.registrationEmail, ...USERS.map(email)] },
    role: { $ne: UserRole.ADMIN },
  }).select('_id').lean();
  const users = [...userIds, ...liveUsers.map((u: any) => u._id as Types.ObjectId)];
  const airlines = [
    ...AIRLINES.map((a) => oid(a.key)),
    ...(await M.Airline.find({ $or: [{ name: LIVE.al3.name }, { code: LIVE.al3.code }] }).select('_id').lean()).map((a: any) => a._id),
  ];
  const hotels = [
    ...['H1', 'H2', 'H4'].map(oid),
    ...(await M.Hotel.find({ name: LIVE.h3.name }).select('_id').lean()).map((h: any) => h._id),
  ];
  return { users, airlines, hotels };
}

async function wipe() {
  const { users, airlines, hotels } = await seedIds();
  const flights = (await M.Flight.find({ airlineId: { $in: airlines } }).select('_id').lean()).map((f: any) => f._id);
  const rooms = (await M.Room.find({ hotelId: { $in: hotels } }).select('_id').lean()).map((r: any) => r._id);
  const fb = (await M.FlightBooking.find({ $or: [{ userId: { $in: users } }, { 'legs.flightId': { $in: flights } }] }).select('_id').lean()).map((b: any) => b._id);
  const hb = (await M.HotelBooking.find({ $or: [{ userId: { $in: users } }, { providerId: { $in: hotels } }] }).select('_id').lean()).map((b: any) => b._id);
  const bookingIds = [...fb, ...hb].map((id: Types.ObjectId) => id.toHexString());
  const posts = (await M.Post.find({ authorId: { $in: users } }).select('_id').lean()).map((p: any) => p._id);
  const comments = (await M.Comment.find({ $or: [{ userId: { $in: users } }, { postId: { $in: posts } }] }).select('_id').lean()).map((c: any) => c._id);
  const reviews = (await M.Review.find({ $or: [{ userId: { $in: users } }, { hotelId: { $in: hotels } }] }).select('_id').lean()).map((r: any) => r._id);
  const itineraries = (await M.Itinerary.find({ userId: { $in: users } }).select('_id').lean()).map((i: any) => i._id);
  const targets = [...posts, ...comments, ...reviews, ...itineraries].map((id: Types.ObjectId) => id.toHexString());

  const counts: Record<string, number> = {};
  const del = async (name: string, m: Model<any>, filter: Record<string, any>) => {
    counts[name] = (await m.deleteMany(filter)).deletedCount ?? 0;
  };
  await del('reports', M.Report, { $or: [{ reporterId: { $in: users } }, { targetId: { $in: targets } }] });
  await del('room-night locks', M.Lock, { $or: [{ bookingId: { $in: hb } }, { roomId: { $in: rooms } }] });
  await del('refunds', M.Refund, { $or: [{ userId: { $in: users } }, { bookingId: { $in: bookingIds } }] });
  await del('payments', M.Payment, { $or: [{ userId: { $in: users } }, { bookingId: { $in: bookingIds } }] });
  await del('policy acceptances', M.Policy, { $or: [{ userId: { $in: users } }, { bookingId: { $in: bookingIds } }] });
  await del('flight bookings', M.FlightBooking, { _id: { $in: fb } });
  await del('hotel bookings', M.HotelBooking, { _id: { $in: hb } });
  await del('reviews', M.Review, { _id: { $in: reviews } });
  await del('likes', M.Like, { $or: [{ userId: { $in: users } }, { postId: { $in: posts } }] });
  await del('comments', M.Comment, { _id: { $in: comments } });
  await del('posts', M.Post, { _id: { $in: posts } });
  await del('itineraries', M.Itinerary, { _id: { $in: itineraries } });
  await del('notifications', M.Notification, { userId: { $in: users } });
  await del('sessions', M.Session, { userId: { $in: users } });
  await del('flights', M.Flight, { _id: { $in: flights } });
  await del('rooms', M.Room, { _id: { $in: rooms } });
  await del('hotels', M.Hotel, { _id: { $in: hotels } });
  await del('airlines', M.Airline, { _id: { $in: airlines } });
  await del('users', M.User, { _id: { $in: users }, role: { $ne: UserRole.ADMIN } });
  // Anything else that belongs to a seed user (favourites, booking attachments, mail jobs …).
  for (const c of await mongoose.connection.db!.listCollections({}, { nameOnly: true }).toArray()) {
    if (c.name.startsWith('system.') || c.name === 'auditlogs' || c.name === 'seed_meta') continue;
    const n = (await mongoose.connection.collection(c.name).deleteMany({ userId: { $in: users } })).deletedCount;
    if (n) counts[c.name] = (counts[c.name] ?? 0) + n;
  }
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  log(`Wiped ${total} seed documents${total ? ` (${Object.entries(counts).filter(([, n]) => n).map(([k, n]) => `${k} ${n}`).join(', ')})` : ''}`);
}

// ------------------------------------------------------------------ accounts

async function seedAccounts() {
  const adminEmail = (process.env.ADMIN_SEED_EMAIL || `admin@${DOMAIN}`).trim().toLowerCase();
  const existing = await getOne(M.User, { email: adminEmail });
  if (existing) {
    if (existing.role !== UserRole.ADMIN) throw new Error(`${adminEmail} exists but is not an administrator`);
    ADMIN_ID = existing._id;
    log(`A1: kept existing administrator ${adminEmail}`);
  } else {
    const password = process.env.ADMIN_SEED_PASSWORD || 'TriplifyAdmin2026!';
    if (!/^(?=.*[A-Za-z])(?=.*\d)[\x20-\x7E]{12,72}$/.test(password)) throw new Error('ADMIN_SEED_PASSWORD must be 12-72 characters with a letter and a digit');
    ADMIN_ID = oid('A1');
    await put(M.User, {
      _id: ADMIN_ID, name: process.env.ADMIN_SEED_NAME || 'Evaluation Admin', email: adminEmail,
      passwordHash: await hash(password, 12), role: UserRole.ADMIN, emailVerifiedAt: past(-60), createdAt: past(-60),
    });
    log(`A1: created administrator ${adminEmail}`);
  }
  if (!/^(?=.*[A-Za-z])(?=.*\d)[\x20-\x7E]{8,72}$/.test(PASSWORD)) throw new Error('SEED_PASSWORD must be 8-72 characters with a letter and a digit');
  const passwordHash = await hash(PASSWORD, 10);
  for (const [i, u] of USERS.entries()) {
    const provider = u.provider ? { providerId: oid(u.provider), providerType: u.role === UserRole.HOTEL_MODERATOR ? 'HOTEL' : 'AIRLINE' } : {};
    await put(M.User, {
      _id: oid(u.key), name: u.name, email: email(u), passwordHash, role: u.role, status: u.status ?? AccountStatus.ACTIVE,
      preferredCurrency: u.key === 'U1' ? 'EGP' : CUR, emailVerifiedAt: past(-45 + i), termsAcceptedAt: past(-45 + i),
      lastLoginAt: past(-2), createdAt: past(-45 + i), ...provider,
    });
  }
  log(`Accounts: A1 + ${USERS.length} seeded (password ${PASSWORD})`);
}

// ------------------------------------------------------------------ airlines & flights

async function seedAirlines() {
  for (const a of AIRLINES) {
    const logo = await storeSeedImage('airlines', `${a.key}:logo`, { data: png(256, 256, a.hue), ext: '.png' });
    await put(M.Airline, {
      _id: oid(a.key), moderatorId: oid(a.mod), name: a.name, code: a.code, contactEmail: `ops.${a.code.toLowerCase()}@${DOMAIN}`,
      logoUrl: `/api/airlines/media/${logo.filename}`, baggagePolicy: a.bag, cancellationTiers: TIERS,
      verified: true, active: true, createdAt: past(-60),
    });
  }
  const clash = await getOne(M.Airline, { code: { $in: AIRLINES.map((a) => a.code) }, _id: { $nin: AIRLINES.map((a) => oid(a.key)) } });
  if (clash) throw new Error(`Airline code ${clash.code} already belongs to "${clash.name}"`);
}

async function seedFlights() {
  for (const f of FLIGHTS) {
    const fromZone = REFS.zones.get(f.from)!;
    const dep = atZone(f.day, f.time, fromZone);
    const arr = new Date(dep.getTime() + minutes(f.minutes));
    await put(M.Flight, {
      _id: oid(f.key), flightNumber: f.number, airlineId: oid(f.airline), departureAirport: f.from, arrivalAirport: f.to,
      departureTimeUtc: dep, arrivalTimeUtc: arr, departureDate: day(f.day),
      cabins: {
        economy: { seatCount: f.economy, price: FARE.economy, freeBags: 1, maxBagWeightKg: 23 },
        business: { seatCount: f.business, price: FARE.business, freeBags: 2, maxBagWeightKg: 32 },
      },
      extraBaggagePricePerKg: 0,
      cancellationTiers: TIERS.map((t) => ({ hoursBeforeDeparture: t.daysBefore * 24, refundPercentage: t.refundPercentage })),
      status: f.status ?? 'SCHEDULED', hasConfirmedBookings: !!f.booked,
      seatMaps: f.seatMap ? { economy: seatLabels('economy', f.seatMap.economy), business: seatLabels('business', f.seatMap.business) } : {},
      seatAssignments: [],
      createdAt: past(-30),
    });
  }
  log(`Flights: ${FLIGHTS.length} (${FLIGHTS.map((f) => `${f.key}=${f.number}`).join(', ')})`);
}

const flightDoc = async (key: string) => (await get(M.Flight, oid(key)))!;

async function buildFlightBooking(key: string, userKey: string, flightKeys: string[], cabin: 'economy' | 'business' = 'economy') {
  const u = userById.get(userKey)!;
  const [firstName, ...rest] = u.name.split(' ');
  const passengers = [{
    firstName, lastName: rest.join(' ') || 'Traveler', dateOfBirth: new Date('1990-05-15T00:00:00Z'),
    passportNumber: `A${sha(key).replace(/\D/g, '').slice(0, 8).padEnd(8, '7')}`, type: 'adult', extraBaggageKg: 0, extraBags: 0,
  }];
  const legs = [];
  const baggage: any = { extraBagPrice: 200, maxExtraBagsPerPassenger: 2, legs: [] };
  for (const fk of flightKeys) {
    const f = await flightDoc(fk);
    const c = f.cabins[cabin];
    const fares = fareBreakdown(c.price, passengers);
    legs.push({
      flightId: f._id, flightNumber: f.flightNumber, cabinClass: cabin, departureAirport: f.departureAirport,
      arrivalAirport: f.arrivalAirport, departureTime: f.departureTimeUtc, arrivalTime: f.arrivalTimeUtc,
      farePerSeat: c.price, baggageCost: 0, legTotal: fares.fareTotal, fareBreakdown: fares, selectedSeats: [],
    });
    baggage.legs.push({ flightId: String(f._id), cabinClass: cabin, freeBags: c.freeBags, maxBagWeightKg: c.maxBagWeightKg });
  }
  const firstAirlineId = (await flightDoc(flightKeys[0])).airlineId;
  const airline = AIRLINES.find((a) => oid(a.key).equals(firstAirlineId))!;
  baggage.extraBagPrice = airline.bag.extraBagPrice;
  baggage.maxExtraBagsPerPassenger = airline.bag.maxExtraBagsPerPassenger;
  return {
    _id: oid(key), userId: oid(userKey), reference: flightRef(), legs, passengers, seatCount: 1, currency: CUR,
    totalPrice: legs.reduce((s, l) => s + l.legTotal, 0), firstDeparture: legs[0].departureTime,
    lastDeparture: legs[legs.length - 1].departureTime,
    cancellationPolicy: TIERS.map((t) => ({ hoursBeforeDeparture: t.daysBefore * 24, refundPercentage: t.refundPercentage })),
    baggagePolicy: baggage,
  };
}

async function confirmedFlightBooking(key: string, userKey: string, flightKey: string, confirmedAt: Date, cancel?: { at: Date; percentage: number }) {
  const b: any = await buildFlightBooking(key, userKey, [flightKey]);
  const refundAmount = cancel ? Math.round(b.totalPrice * cancel.percentage) / 100 : undefined;
  const pay = await paid({
    key, type: BookingType.FLIGHT, bookingId: b._id, userId: b.userId, amount: b.totalPrice, acceptedAt: confirmedAt,
    policySnapshot: { cancellationTiers: TIERS, baggagePolicy: b.baggagePolicy },
    refund: cancel ? { amount: refundAmount!, percentage: cancel.percentage, at: cancel.at } : undefined,
  });
  await put(M.FlightBooking, {
    ...b, status: cancel ? 'CANCELLED' : 'CONFIRMED', paymentId: pay.paymentId, confirmedAt, createdAt: new Date(confirmedAt.getTime() - minutes(4)),
    updatedAt: cancel?.at ?? confirmedAt,
    ...(cancel ? { cancelledAt: cancel.at, cancelledBy: 'USER', refundAmount, refundStatus: 'SUCCEEDED', refundId: pay.refundId?.toHexString() } : {}),
  });
  return { booking: b, pay };
}

async function seedFlightBookings() {
  const out: Record<string, any> = {};
  out.FB1 = await confirmedFlightBooking('FB1', 'U1', 'F4', past(-12, '18:20'));
  out.FB2 = await confirmedFlightBooking('FB2', 'U1', 'F2', past(-9, '12:10'), { at: past(-2, '09:30'), percentage: 100 });
  out.FB3 = await confirmedFlightBooking('FB3', 'U2', 'F4', past(-11, '20:05'));
  out.FB4 = await confirmedFlightBooking('FB4', 'U6', 'F9', past(-8, '13:40'));
  out.FB5 = await confirmedFlightBooking('FB5', 'U2', 'F5', past(-7, '10:15'));
  out.FB6 = await confirmedFlightBooking('FB6', 'U1', 'F6', past(-25, '16:45'));

  // FB7: U2's hold on F3 (the last-seat flight) that expired; seat already released, PaymentIntent cancelled.
  const fb7: any = await buildFlightBooking('FB7', 'U2', ['F3']);
  const holdAt = new Date(NOW.getTime() - minutes(45));
  await put(M.Policy, { _id: oid('FB7:policy'), bookingId: fb7._id.toHexString(), bookingType: BookingType.FLIGHT, userId: fb7.userId, accepted: true, acceptedAt: holdAt, snapshotPolicies: { cancellationTiers: TIERS }, createdAt: holdAt });
  await cancelledIntent('FB7', BookingType.FLIGHT, fb7._id, fb7.userId, fb7.totalPrice, holdAt);
  await put(M.FlightBooking, { ...fb7, status: 'EXPIRED', createdAt: new Date(holdAt.getTime() - minutes(1)), updatedAt: new Date(holdAt.getTime() + minutes(11)) });

  // NOT1: FB1 schedule-change history (times unchanged since; the notification is the evidence).
  const f4 = await flightDoc('F4');
  await put(M.Notification, {
    _id: oid('NOT1:schedule'), userId: oid('U1'), title: 'Flight schedule changed',
    message: `Flight ${f4.flightNumber} (booking ${out.FB1.booking.reference}) now departs ${f4.departureTimeUtc.toISOString()} (UTC).`,
    type: NotificationType.FLIGHT_SCHEDULE_CHANGED, read: false,
    metadata: { bookingId: out.FB1.booking._id.toHexString(), bookingType: BookingType.FLIGHT, reference: out.FB1.booking.reference, flightId: String(f4._id) },
    createdAt: past(-3, '08:00'),
  });
  await put(M.Notification, {
    _id: oid('NOT1:confirmed'), userId: oid('U1'), title: 'Flight Booking Confirmed',
    message: `Flight booking ${out.FB1.booking.reference} is confirmed.`, type: NotificationType.BOOKING_CONFIRMED, read: false,
    metadata: { bookingId: out.FB1.booking._id.toHexString(), bookingType: BookingType.FLIGHT, reference: out.FB1.booking.reference },
    createdAt: past(-12, '18:21'),
  });
  await put(M.Notification, {
    _id: oid('NOT1:cancelled'), userId: oid('U1'), title: 'Flight booking cancelled',
    message: `Flight booking ${out.FB2.booking.reference} was cancelled.`, type: NotificationType.BOOKING_CANCELLED, read: false,
    metadata: { bookingId: out.FB2.booking._id.toHexString(), bookingType: BookingType.FLIGHT },
    createdAt: past(-2, '09:30'),
  });
  await put(M.Notification, {
    _id: oid('NOT1:refund'), userId: oid('U1'), title: 'Refund Processed',
    message: `A refund of ${out.FB2.booking.totalPrice} ${CUR} (100%) has been issued for your flight cancellation.`,
    type: NotificationType.REFUND_ISSUED, read: false,
    metadata: { bookingId: out.FB2.booking._id.toHexString(), refundId: out.FB2.pay.refundId?.toHexString(), amount: out.FB2.booking.totalPrice },
    createdAt: past(-2, '09:31'),
  });
  log('Flight bookings: FB1-FB6 paid with Stripe (FB2 refunded 100%), FB7 expired (PaymentIntent cancelled)');
  return out;
}

// ------------------------------------------------------------------ hotels

async function seedHotels() {
  const cairo = REFS.cairo;
  const second = REFS.second;
  const hotels = [
    {
      key: 'H1', mod: 'M3', name: 'Evaluation Nile Hotel', city: cairo.name, country: REFS.egypt.name, tz: cairo.timeZone,
      address: '1 Corniche El Nil, Garden City, Cairo', stars: 5,
      amenities: ['Free Wi-Fi', 'Outdoor pool', 'Spa', 'Restaurant', 'Fitness room', 'Airport transfer', 'Rooftop terrace'],
      photos: ['area-01.jpg', 'room-01.jpg', 'room-02.jpg'],
      description: 'A five-star evaluation hotel on the Nile corniche in Garden City. Fictional property for testing search and booking.',
    },
    {
      key: 'H2', mod: 'M4', name: 'Evaluation Garden Inn', city: cairo.name, country: REFS.egypt.name, tz: cairo.timeZone,
      address: '25 Road 9, Maadi, Cairo', stars: 3, amenities: ['Free Wi-Fi', 'Garden', 'Breakfast available'],
      photos: ['area-03.jpg', 'room-03.jpg'],
      description: 'A quiet three-star evaluation inn in Maadi with no reviews yet. Fictional property.',
    },
    {
      key: 'H4', mod: undefined, name: `Evaluation Karnak Lodge`, city: second.name, country: (REFS.secondCountry ?? REFS.egypt).name, tz: second.timeZone,
      address: `8 Temple Road, ${second.name}`, stars: 4, amenities: ['Free Wi-Fi', 'Outdoor pool', 'Restaurant'],
      photos: ['area-05.jpg', 'room-05.jpg', 'room-06.jpg'],
      description: `A four-star evaluation lodge in ${second.name}. Fictional property.`,
    },
  ];
  for (const h of hotels) {
    const images = [];
    for (const [i, p] of h.photos.entries())
      images.push(`/api/hotels/media/${(await storeSeedImage('hotels', `${h.key}:photo:${i}`, photo(p, [180, 140, 90]))).filename}`);
    await put(M.Hotel, {
      _id: oid(h.key), moderatorId: h.mod ? oid(h.mod) : undefined, name: h.name, description: h.description, city: h.city,
      country: h.country, address: h.address, starClass: h.stars, amenities: h.amenities, images, active: true, verified: true,
      timeZone: h.tz, checkInTime: HOTEL_TIME.checkIn, checkOutTime: HOTEL_TIME.checkOut, cancellationTiers: TIERS,
      rating: 0, reviewCount: 0, createdAt: past(-90),
    });
  }
  const normalize = (v: string) => v.trim().replace(/\s+/g, ' ').toLocaleLowerCase('en');
  for (const r of ROOMS) {
    await put(M.Room, {
      _id: oid(r.key), hotelId: oid(r.hotel), name: r.name, nameKey: normalize(r.name), number: r.number, numberKey: normalize(r.number),
      type: r.type, beds: r.beds, maxOccupancy: r.occ, pricePerNight: r.price, active: true,
      availability: [{ from: day(1), to: day(31) }],
      blocked: r.blocked ? [{ from: day(r.blocked[0]), to: day(r.blocked[1]) }] : [],
      createdAt: past(-90),
    });
  }
  log(`Hotels: H1 (R1-R8), H2 (2 rooms), H4 in ${second.name} (2 rooms)`);
}

interface StaySpec {
  key: string; user: string; room: string; checkIn: number; checkOut: number;
  status: HotelBookingStatus; bookedAt: Date; cancel?: { at: Date; percentage: number; daysBefore: number };
}
async function hotelBooking(s: StaySpec) {
  const room = ROOMS.find((r) => r.key === s.room)!;
  const hotel = await get(M.Hotel, oid(room.hotel));
  const checkInDate = day(s.checkIn);
  const checkOutDate = day(s.checkOut);
  const nights = stayNights(checkInDate, checkOutDate);
  const cents = Math.round(room.price * 100);
  const total = cents * nights.length;
  const bookingId = oid(s.key);
  const base: Record<string, any> = {
    _id: bookingId, userId: oid(s.user), providerId: hotel._id, providerType: 'HOTEL', hotelName: hotel.name, timeZone: hotel.timeZone,
    checkInDate, checkOutDate, checkInAt: zonedDateTimeToUtc(checkInDate, hotel.checkInTime, hotel.timeZone),
    checkOutAt: zonedDateTimeToUtc(checkOutDate, hotel.checkOutTime, hotel.timeZone), nights: nights.length,
    rooms: [{
      roomId: oid(room.key), roomName: room.name, roomType: room.type, beds: room.beds, maxOccupancy: room.occ,
      pricePerNightCents: cents, subtotalCents: total, adults: 2, childrenAges: [],
    }],
    totalAmountCents: total, currency: CUR,
    policy: { checkInTime: hotel.checkInTime, checkOutTime: hotel.checkOutTime, cancellationTiers: hotel.cancellationTiers },
    createdAt: new Date(s.bookedAt.getTime() - minutes(3)),
  };
  if (s.status === HotelBookingStatus.EXPIRED) {
    await cancelledIntent(s.key, BookingType.HOTEL, bookingId, oid(s.user), total / 100, s.bookedAt);
    await put(M.HotelBooking, { ...base, status: s.status, expiredAt: new Date(s.bookedAt.getTime() + minutes(11)), updatedAt: new Date(s.bookedAt.getTime() + minutes(11)) });
    return base;
  }
  const refundCents = s.cancel ? Math.round((total * s.cancel.percentage) / 100) : 0;
  const pay = await paid({
    key: s.key, type: BookingType.HOTEL, bookingId, userId: oid(s.user), amount: total / 100, acceptedAt: s.bookedAt,
    policySnapshot: { checkInTime: hotel.checkInTime, checkOutTime: hotel.checkOutTime, cancellationTiers: hotel.cancellationTiers },
    refund: s.cancel ? { amount: refundCents / 100, percentage: s.cancel.percentage, at: s.cancel.at } : undefined,
  });
  const doc: Record<string, any> = {
    ...base, status: s.status, reference: hotelRef(), paymentId: pay.paymentId.toHexString(), confirmedAt: s.bookedAt, updatedAt: s.bookedAt,
  };
  if (s.status === HotelBookingStatus.COMPLETED) doc.completedAt = doc.updatedAt = new Date(base.checkOutAt.getTime() + minutes(5));
  if (s.cancel)
    Object.assign(doc, {
      cancelledAt: s.cancel.at, updatedAt: s.cancel.at,
      cancellation: {
        daysBefore: s.cancel.daysBefore, refundPercentage: s.cancel.percentage, refundAmountCents: refundCents,
        refundStatus: 'SUCCEEDED', refundId: pay.refundId?.toHexString(), cancelledBy: 'USER',
      },
    });
  await put(M.HotelBooking, doc);
  if (s.status === HotelBookingStatus.CONFIRMED)
    for (const night of nights) await put(M.Lock, { _id: oid(`${s.key}:lock:${night}`), roomId: oid(room.key), night, bookingId });
  return doc;
}

const REVIEW_TEXT = [
  'Spotless rooms and a great view of the Nile.', 'Friendly staff, breakfast could be better.', 'Perfect location for exploring downtown.',
  'Quiet room, comfortable bed, slow Wi-Fi.', 'Excellent pool and spa, would stay again.', 'Good value for a five-star hotel.',
  'Check-in took a while but the suite was lovely.', 'Room was smaller than the photos suggest.', 'Wonderful rooftop dinner.',
  'Helpful concierge arranged our pyramids trip.', 'Noisy street side room, ask for the Nile side.', 'Great stay overall.',
];
async function seedHotelBookings() {
  const out: Record<string, any> = {};
  out.HB1 = await hotelBooking({ key: 'HB1', user: 'U1', room: 'R7', checkIn: -8, checkOut: -5, status: HotelBookingStatus.COMPLETED, bookedAt: past(-30, '11:00') });
  out.HB2 = await hotelBooking({ key: 'HB2', user: 'U1', room: 'R1', checkIn: 20, checkOut: 22, status: HotelBookingStatus.CONFIRMED, bookedAt: past(-6, '15:20') });
  out.HB4 = await hotelBooking({ key: 'HB4', user: 'U2', room: 'R8', checkIn: 5, checkOut: 6, status: HotelBookingStatus.CONFIRMED, bookedAt: past(-10, '09:40') });
  out.HB5 = await hotelBooking({ key: 'HB5', user: 'U2', room: 'R4', checkIn: 6, checkOut: 7, status: HotelBookingStatus.CONFIRMED, bookedAt: past(-9, '17:05') });
  out.HB6 = await hotelBooking({
    key: 'HB6', user: 'U1', room: 'R2', checkIn: 3, checkOut: 5, status: HotelBookingStatus.CANCELLED, bookedAt: past(-8, '19:30'),
    cancel: { at: past(-1, '10:00'), percentage: 50, daysBefore: 4 },
  });
  out.HB3 = await hotelBooking({ key: 'HB3', user: 'U2', room: 'R3', checkIn: 10, checkOut: 11, status: HotelBookingStatus.EXPIRED, bookedAt: new Date(NOW.getTime() - minutes(40)) });

  // RV1: 12 completed stays on H1 by 12 different users, each with a review (never on R6).
  const reviewers = ['U2', 'U5', 'U6', 'U7', 'X1', 'X2', 'X3', 'X4', 'X5', 'X6', 'X7', 'X8'];
  const rooms = ['R1', 'R2', 'R3', 'R4', 'R5', 'R8', 'R7'];
  const ratings = [5, 4, 5, 3, 5, 4, 4, 2, 5, 5, 3, 4];
  for (const [i, user] of reviewers.entries()) {
    const ci = -(16 + 6 * i);
    const stay = await hotelBooking({ key: `RV1:${user}:stay`, user, room: rooms[i % rooms.length], checkIn: ci, checkOut: ci + 2, status: HotelBookingStatus.COMPLETED, bookedAt: past(ci - 14, '12:00') });
    await put(M.Review, {
      _id: oid(`RV1:${user}`), bookingId: stay._id, hotelId: oid('H1'), userId: oid(user), rating: ratings[i], text: REVIEW_TEXT[i],
      hidden: false, createdAt: past(ci + 3, '20:00'),
    });
  }
  const avg = Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10;
  await M.Hotel.updateOne({ _id: oid('H1') }, { $set: { rating: avg, reviewCount: ratings.length } });
  await put(M.Notification, {
    _id: oid('NOT1:hotel-confirmed'), userId: oid('U1'), title: 'Hotel reservation confirmed',
    message: `Reservation ${out.HB2.reference} at ${out.HB2.hotelName} (${out.HB2.checkInDate} to ${out.HB2.checkOutDate}) is confirmed.`,
    type: NotificationType.BOOKING_CONFIRMED, read: false,
    metadata: { bookingId: out.HB2._id.toHexString(), bookingType: BookingType.HOTEL, reference: out.HB2.reference }, createdAt: past(-6, '15:21'),
  });
  log(`Hotel bookings: HB1-HB6 (HB6 refunded 50%, HB3 expired), RV1 ${reviewers.length} completed stays + reviews (avg ${avg})`);
  return out;
}

// ------------------------------------------------------------------ itineraries

let activityImageCount = 0;
async function activity(key: string, title: string, o: { description?: string; time?: string; location?: string; cost?: number; currency?: string; images?: number } = {}) {
  const images = [];
  for (let i = 0; i < (o.images ?? 0); i++) {
    const stored = await storeSeedImage('activities', `${key}:img:${i}`, photo(`room-0${(activityImageCount++ % 9) + 1}.jpg`, [60, 120, 180]));
    images.push({
      _id: oid(`${key}:img:${i}`), url: `/api/activities/media/${stored.filename}`, filename: stored.filename,
      originalName: `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${i + 1}${stored.filename.slice(-4)}`,
      mimeType: stored.mimeType, size: stored.size, uploadedAt: past(-5),
    });
  }
  return {
    _id: oid(key), title, description: o.description, time: o.time, location: o.location, cost: o.cost ?? 0,
    currency: o.cost ? o.currency ?? 'EGP' : undefined, images,
  };
}
function itDay(key: string, n: number, startOffset: number, city: any, extra: { theme?: string; activities?: any[]; budgets?: any[] } = {}) {
  return {
    _id: oid(`${key}:day:${n}`), dayNumber: n, date: day(startOffset + n - 1), cityCode: city.code, cityName: city.name,
    theme: extra.theme, activities: extra.activities ?? [], budgets: extra.budgets ?? [],
  };
}
const budget = (key: string, category: BudgetCategory, amount: number, currency = 'EGP', description?: string) =>
  ({ _id: oid(key), category, amount, currency, description });

async function seedItineraries() {
  const C = REFS.cairo;
  const L = REFS.second;
  const countries = [...new Set(['EG', L.country])];

  // I1: private, start D+5, Cairo, Cairo, Luxor, Luxor, notes + activity each day.
  await put(M.Itinerary, {
    _id: oid('I1'), userId: oid('U1'), title: `Cairo and ${L.name} long weekend`, countries, startDate: day(5), isPublic: false,
    description: 'Private plan. Notes: book the sleeper train early, carry cash for tips, museum closes at 17:00.',
    days: [
      itDay('I1', 1, 5, C, { theme: 'Arrival and Downtown', activities: [await activity('I1:a1', 'Egyptian Museum', { time: '10:00', location: 'Tahrir Square', description: 'Note: buy the photo pass at the gate.' })] }),
      itDay('I1', 2, 5, C, { theme: 'Giza', activities: [await activity('I1:a2', 'Giza Pyramids and Sphinx', { time: '08:00', location: 'Giza Plateau', description: 'Note: go early to beat the heat.' })] }),
      itDay('I1', 3, 5, L, { theme: 'East Bank', activities: [await activity('I1:a3', 'Karnak Temple', { time: '07:30', description: 'Note: hire a licensed guide at the entrance.' })] }),
      itDay('I1', 4, 5, L, { theme: 'West Bank', activities: [await activity('I1:a4', 'Valley of the Kings', { time: '06:30', description: 'Note: three tombs per ticket.' })] }),
    ],
    transportCosts: [], createdAt: past(-14),
  });

  // I2: public, "Nile" in the title, 5 days, activities with images, budgets and transport.
  await put(M.Itinerary, {
    _id: oid('I2'), userId: oid('U1'), title: `Nile Highlights: Cairo to ${L.name}`, countries, startDate: day(30), isPublic: true,
    description: 'Five days along the Nile with museums, temples and a felucca sunset.',
    days: [
      itDay('I2', 1, 30, C, {
        theme: 'Pharaohs', activities: [await activity('I2:a1', 'Grand Egyptian Museum', { time: '10:00', cost: 1500, images: 2 })],
        budgets: [budget('I2:b1', BudgetCategory.FOOD, 600), budget('I2:b2', BudgetCategory.ACCOMMODATION, 3000)],
      }),
      itDay('I2', 2, 30, C, {
        theme: 'Old Cairo', activities: [await activity('I2:a2', 'Khan el-Khalili bazaar', { time: '17:00', images: 1 })],
        budgets: [budget('I2:b3', BudgetCategory.FOOD, 450), budget('I2:b4', BudgetCategory.IN_CITY_TRANSPORT, 250)],
      }),
      itDay('I2', 3, 30, L, {
        theme: 'Karnak', activities: [await activity('I2:a3', 'Karnak Temple sound and light', { time: '19:00', cost: 900, images: 1 })],
        budgets: [budget('I2:b5', BudgetCategory.ACCOMMODATION, 2200)],
      }),
      itDay('I2', 4, 30, L, {
        theme: 'West Bank', activities: [await activity('I2:a4', 'Valley of the Kings', { time: '06:30', cost: 750, images: 1 })],
        budgets: [budget('I2:b6', BudgetCategory.FOOD, 400)],
      }),
      itDay('I2', 5, 30, L, {
        theme: 'On the river', activities: [await activity('I2:a5', 'Felucca sunset sail', { time: '17:30', cost: 400, images: 1 })],
        budgets: [budget('I2:b7', BudgetCategory.ACTIVITIES, 200, 'EGP', 'Tips')],
      }),
    ],
    transportCosts: [
      { _id: oid('I2:t1'), fromCity: C.name, toCity: L.name, transportType: TransportType.TRAIN, departureDate: day(32), cost: 1100, currency: 'EGP', notes: 'Overnight sleeper' },
      { _id: oid('I2:t2'), fromCity: L.name, toCity: C.name, transportType: TransportType.FLIGHT, departureDate: day(35), cost: 2400, currency: 'EGP' },
    ],
    createdAt: past(-20),
  });

  // I3: public, exactly 60 days (30 Cairo + 30 second city); I3c: U2's clone.
  const i3Days = (key: string) =>
    Array.from({ length: 60 }, (_, i) => itDay(key, i + 1, 60, i < 30 ? C : L, { theme: i === 0 ? 'Start of a long journey' : undefined }));
  const i3 = await put(M.Itinerary, {
    _id: oid('I3'), userId: oid('U1'), title: '60 Days Across Egypt', countries, startDate: day(60), isPublic: true,
    description: 'The longest itinerary allowed: sixty days, one city block at a time.', days: i3Days('I3'), transportCosts: [], createdAt: past(-25),
  });
  await put(M.Itinerary, {
    _id: oid('I3c'), userId: oid('U2'), title: `Copy of ${i3.title}`, countries, startDate: day(60), isPublic: false,
    description: i3.description, days: i3Days('I3c'), transportCosts: [],
    clonedFrom: { itineraryId: oid('I3'), originalAuthorId: oid('U1'), originalAuthorName: userById.get('U1')!.name, clonedAt: past(-4) },
    createdAt: past(-4),
  });

  // I4: private, EGP only: 500 + 2000 + 300 + activity 700 + intercity 1000 = 4500.
  await put(M.Itinerary, {
    _id: oid('I4'), userId: oid('U1'), title: 'Budget check trip', countries, startDate: day(20), isPublic: false,
    days: [
      itDay('I4', 1, 20, C, {
        activities: [await activity('I4:a1', 'Citadel of Saladin', { time: '09:00', cost: 700, currency: 'EGP' })],
        budgets: [
          budget('I4:b1', BudgetCategory.FOOD, 500), budget('I4:b2', BudgetCategory.ACCOMMODATION, 2000),
          budget('I4:b3', BudgetCategory.IN_CITY_TRANSPORT, 300),
        ],
      }),
      itDay('I4', 2, 20, L),
    ],
    transportCosts: [{ _id: oid('I4:t1'), fromCity: C.name, toCity: L.name, transportType: TransportType.TRAIN, departureDate: day(21), cost: 1000, currency: 'EGP' }],
    createdAt: past(-10),
  });

  // I5: private, mixed currencies: food 1000 EGP + activity 50 USD.
  await put(M.Itinerary, {
    _id: oid('I5'), userId: oid('U1'), title: 'Mixed currency day', countries: ['EG'], startDate: day(25), isPublic: false,
    days: [itDay('I5', 1, 25, C, {
      activities: [await activity('I5:a1', 'Nile dinner cruise', { time: '20:00', cost: 50, currency: 'USD' })],
      budgets: [budget('I5:b1', BudgetCategory.FOOD, 1000)],
    })],
    transportCosts: [], createdAt: past(-9),
  });

  // I6: U5 public (hidden once U5 deactivates); I7: U2 public (reported in REP4).
  await put(M.Itinerary, {
    _id: oid('I6'), userId: oid('U5'), title: 'Weekend in Cairo', countries: ['EG'], startDate: day(40), isPublic: true,
    days: [itDay('I6', 1, 40, C, { activities: [await activity('I6:a1', 'Al-Azhar Park', { time: '16:00' })] }), itDay('I6', 2, 40, C)],
    transportCosts: [], createdAt: past(-18),
  });
  await put(M.Itinerary, {
    _id: oid('I7'), userId: oid('U2'), title: 'Old Cairo Food Walk', countries: ['EG'], startDate: day(45), isPublic: true,
    days: [itDay('I7', 1, 45, C, { activities: [await activity('I7:a1', 'Koshary tasting', { time: '13:00', cost: 120, currency: 'EGP' })] })],
    transportCosts: [], createdAt: past(-16),
  });
  log('Itineraries: I1-I7 and I3c');
}

// ------------------------------------------------------------------ blog

async function postImages(key: string, specs: { file: string; png?: boolean }[]) {
  const images = [];
  for (const [i, s] of specs.entries()) {
    const img = s.png ? { data: png(640, 400, [30, 110, 170]), ext: '.png' as const } : photo(s.file, [200, 150, 60]);
    const stored = await storeSeedImage('blog-posts', `${key}:img:${i}`, img);
    images.push({
      id: stored.filename.slice(0, 36), filename: stored.filename, url: `/api/blog/media/${stored.filename}`,
      originalName: `${key.toLowerCase()}-${i + 1}${stored.filename.slice(-4)}`, mimeType: stored.mimeType, size: stored.size, uploadedAt: past(-15),
    });
  }
  return images;
}
async function post(key: string, author: string, o: { title: string; body: string; tags: string[]; status?: BlogPostStatus; publishedAt?: Date; images?: any[]; itineraryId?: Types.ObjectId }) {
  const status = o.status ?? BlogPostStatus.PUBLISHED;
  return put(M.Post, {
    _id: oid(key), authorId: oid(author), title: o.title, body: o.body, status, tags: o.tags, images: o.images ?? [],
    publishedAt: status === BlogPostStatus.PUBLISHED ? o.publishedAt ?? past(-10) : undefined, itineraryId: o.itineraryId,
    hidden: false, createdAt: new Date((o.publishedAt ?? past(-10)).getTime() - minutes(90)), updatedAt: o.publishedAt ?? past(-10),
  });
}
const comment = (key: string, postKey: string, user: string, content: string, at: Date) =>
  put(M.Comment, { _id: oid(key), postId: oid(postKey), userId: oid(user), content, hidden: false, createdAt: at });
const like = (postKey: string, user: string, at: Date) =>
  put(M.Like, { _id: oid(`like:${postKey}:${user}`), postId: oid(postKey), userId: oid(user), createdAt: at });

async function seedBlog() {
  await post('P1', 'U1', {
    title: 'Draft: packing list for Egypt in winter', body: 'Layers for chilly mornings, sunscreen for the afternoons. Still editing this one.',
    tags: ['egypt', 'packing'], status: BlogPostStatus.DRAFT, images: await postImages('P1', [{ file: 'area-04.jpg' }]),
  });
  await post('P2', 'U1', {
    title: 'Five days on the Nile', body: 'From the Grand Egyptian Museum to a felucca at sunset: what worked, what I would skip, and what it cost.',
    tags: ['egypt', 'nile'], publishedAt: past(-15, '18:00'), itineraryId: oid('I2'),
    images: await postImages('P2', [{ file: 'area-02.jpg' }, { file: '', png: true }]),
  });
  await post('P3', 'U2', { title: 'Street food in Old Cairo', body: 'Koshary, ta3meya and feteer: a two-hour walk through the best stalls.', tags: ['food', 'cairo'], publishedAt: past(-13, '12:00') });
  await post('P15', 'U5', { title: 'A weekend in Zamalek', body: 'Bookshops, galleries and quiet cafes on the island.', tags: ['cairo'], publishedAt: past(-12, '09:00') });
  await post('P16', 'U6', { title: 'Coptic Cairo in one afternoon', body: 'The Hanging Church, Ben Ezra Synagogue and the Coptic Museum.', tags: ['cairo', 'history'], publishedAt: past(-11, '15:00') });

  // P4-P14: 11 "Luxor" posts by 11 different users; scores 12..3 with P13 = P14 = 3 (different dates).
  const authors = ['X1', 'X2', 'X3', 'X4', 'X5', 'X6', 'X7', 'X8', 'X9', 'X10', 'U7'];
  const scores = [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 3];
  const pool = ['U1', 'U2', 'U7', 'X1', 'X2', 'X3', 'X4', 'X5', 'X6', 'X7', 'X8', 'X9', 'X10'];
  const titles = ['Sunrise balloon ride over Luxor', 'Luxor on a budget', 'Karnak by night in Luxor', 'Luxor West Bank by bicycle',
    'Where to eat in Luxor', 'Luxor with kids', 'Two days in Luxor', 'Luxor temple photography tips', 'A felucca day in Luxor',
    'Luxor museum guide', 'Luxor in the off season'];
  for (let i = 0; i < 11; i++) {
    const key = `P${i + 4}`;
    const publishedAt = past(-40 + i * 2, '10:00');
    await post(key, authors[i], { title: titles[i], body: `${titles[i]}: notes from my trip to Luxor, with prices and timings.`, tags: ['luxor', 'egypt'], publishedAt });
    const likes = Math.min(scores[i], 7);
    const others = pool.filter((u) => u !== authors[i]);
    for (let k = 0; k < likes; k++) await like(key, others[k], new Date(publishedAt.getTime() + minutes(30 + k)));
    for (let k = 0; k < scores[i] - likes; k++)
      await comment(`${key}:c${k + 1}`, key, others[(likes + k) % others.length], 'Thanks, this helped me plan my visit.', new Date(publishedAt.getTime() + minutes(120 + k)));
  }

  // C1/L1 (U2 on P2), U5's comment on P2, C2 (reported in REP2) on P2, C3 (direct moderation) on P3.
  await comment('C1', 'P2', 'U2', 'Great write-up, the felucca tip was spot on.', past(-14, '09:00'));
  await like('P2', 'U2', past(-14, '09:01'));
  await comment('C-U5', 'P2', 'U5', 'Saving this for my trip next spring.', past(-14, '11:00'));
  await comment('C2', 'P2', 'X1', 'Buy cheap fake tours here: totally-not-a-scam.example', past(-13, '22:00'));
  await comment('C3', 'P3', 'X2', 'This post is useless and so is the author.', past(-12, '21:00'));
  log('Blog: P1 (draft), P2, P3, P4-P14 (Luxor set), P15 (U5), P16 (U6), comments C1-C3, like L1');
}

// ------------------------------------------------------------------ admin: reports, audit

async function seedAdminData() {
  const reports = [
    { key: 'REP1', by: 'U2', type: ReportTargetType.POST, target: oid('P5'), reason: 'Copied text from another site.' },
    { key: 'REP2', by: 'U7', type: ReportTargetType.COMMENT, target: oid('C2'), reason: 'Spam link in comment.' },
    { key: 'REP3', by: 'X9', type: ReportTargetType.REVIEW, target: oid('RV1:X8'), reason: 'Review mentions the wrong hotel.' },
    { key: 'REP4', by: 'X10', type: ReportTargetType.ITINERARY, target: oid('I7'), reason: 'Itinerary title is misleading.' },
  ];
  for (const [i, r] of reports.entries())
    await put(M.Report, {
      _id: oid(r.key), reporterId: oid(r.by), targetType: r.type, targetId: r.target.toHexString(), reason: r.reason,
      status: ReportStatus.OPEN, createdAt: past(-5 + i, '14:00'),
    });
  const logs = [
    { key: 'LOG1:a', action: 'ACCOUNT_SUSPENDED', target: oid('U3'), type: 'USER', before: 'ACTIVE', after: 'SUSPENDED', at: past(-20, '10:00') },
    { key: 'LOG1:b', action: 'MODERATOR_CREATED', target: oid('M1'), type: 'USER', before: undefined, after: 'ACTIVE', at: past(-45, '09:00') },
    { key: 'LOG1:c', action: 'PROVIDER_VERIFIED', target: oid('AL1'), type: 'AIRLINE', before: 'UNVERIFIED', after: 'VERIFIED', at: past(-44, '09:30') },
    { key: 'LOG1:d', action: 'PROVIDER_VERIFIED', target: oid('H1'), type: 'HOTEL', before: 'UNVERIFIED', after: 'VERIFIED', at: past(-44, '09:45') },
  ];
  for (const l of logs)
    await put(M.Audit, {
      _id: oid(l.key), actorId: ADMIN_ID.toHexString(), action: l.action, targetId: l.target.toHexString(), targetType: l.type,
      beforeStatus: l.before, afterStatus: l.after, outcome: 'SUCCESS', occurredAt: l.at, createdAt: l.at,
    });
  log('Admin: REP1-REP4 open, 4 audit entries');
}

// ------------------------------------------------------------------ bonus rows (BON-CHG, BON-AN)

const FAVOURITES: [string, 'HOTEL' | 'FLIGHT' | 'ITINERARY' | 'BLOG_POST', string][] = [
  ['FAV1', 'HOTEL', 'H1'], ['FAV2', 'FLIGHT', 'F1'], ['FAV3', 'ITINERARY', 'I2'], ['FAV4', 'BLOG_POST', 'P2'],
];
async function seedBonus() {
  // BON-CHG: U2's paid booking on F12 with seat 10A selected. Changing it to F13 keeps airline, route,
  // cabin and fare, clears the old seat, and the traveler then picks a seat on F13.
  const fb8 = await confirmedFlightBooking('FB8', 'U2', 'F12', past(-6, '11:30'));
  const seat = seatLabels('economy', 1)[0];
  await M.FlightBooking.updateOne({ _id: oid('FB8') }, { $set: { 'legs.0.selectedSeats': [seat] } });
  await M.Flight.collection.updateOne({ _id: oid('F12') }, { $set: { seatAssignments: [{ seat, cabinClass: 'economy', bookingId: oid('FB8') }] } });
  // BON-AN: favourites of every type, so "favourites by type" in the admin analytics is not empty.
  for (const [key, type, target] of FAVOURITES)
    await put(M.Favourite, { _id: oid(key), userId: oid('U2'), type, targetId: oid(target), createdAt: past(-3, '19:00') });
  log(`Bonus: FB8 ${fb8.booking.reference} (U2, F12 seat ${seat}) changeable to F13; ${FAVOURITES.length} favourites for U2`);
}

// ------------------------------------------------------------------ re-apply rows (U4, S1, HOLD-F5)

async function reapplyU4() {
  const lockedUntil = new Date(Date.now() + minutes(15));
  const res = await M.User.updateOne({ _id: oid('U4') }, { $set: { failedLoginAttempts: 5, lockedUntil, status: AccountStatus.ACTIVE }, $inc: { loginRevision: 1 } });
  if (!res.matchedCount) throw new Error('U4 does not exist; run a full seed first');
  log(`U4 locked until ${fmtLocal(lockedUntil, TZ)}`);
  return lockedUntil;
}

async function reapplyS1() {
  const user = await get(M.User, oid('U2'), '+authVersion');
  if (!user) throw new Error('U2 does not exist; run a full seed first');
  const sid = oid('S1');
  const refresh = `${sid.toHexString()}.${randomBytes(32).toString('base64url')}`;
  const lastActivityAt = new Date(Date.now() - minutes(35));
  await put(M.Session, {
    _id: sid, userId: user._id, refreshHash: sha(refresh), authVersion: user.authVersion ?? 0, lastActivityAt,
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), createdAt: new Date(Date.now() - minutes(50)),
  });
  const secret = process.env.JWT_ACCESS_SECRET;
  const access = secret ? await new JwtService({ secret }).signAsync({ sub: user._id.toHexString(), sid: sid.toHexString() }, { expiresIn: '10m', algorithm: 'HS256' }) : undefined;
  mkdirSync(OUT_DIR, { recursive: true });
  const api = process.env.SEED_API_URL || 'http://localhost:3000';
  writeFileSync(join(OUT_DIR, 'S1-cookies.txt'), [
    `S1: U2 (${email(userById.get('U2')!)}) session, last activity ${fmtLocal(lastActivityAt, TZ)} (more than 30 minutes ago).`,
    `Created ${fmtLocal(new Date(), TZ)}. The access token itself is valid for 10 minutes; re-apply right before the slot.`,
    '',
    access ? `access_token=${access}` : 'access_token: set JWT_ACCESS_SECRET and re-run --reapply s1 to get one',
    `refresh_token=${refresh}`,
    '',
    'Browser: set both cookies on the backend origin (access_token path /api, refresh_token path /api/auth), then open a protected page.',
    `curl: curl -i ${api}/api/users/me -H "Cookie: access_token=${access ?? '<token>'}"   -> 401 AUTHENTICATION_REQUIRED`,
    `      curl -i -X POST ${api}/api/auth/refresh -H "Cookie: refresh_token=${refresh}"   -> 401 (idle session cannot be refreshed)`,
    '',
  ].join('\n'));
  log(`S1 idle session for U2 written to seed-output/S1-cookies.txt${access ? '' : ' (no JWT_ACCESS_SECRET: refresh cookie only)'}`);
}

async function reapplyHoldF5() {
  if (!stripe) preflightStripe();
  const f5 = await get(M.Flight, oid('F5'));
  if (!f5) throw new Error('F5 does not exist; run a full seed first');
  if (f5.status !== 'SCHEDULED') throw new Error(`F5 is ${f5.status}; restore it with a full seed before re-applying HOLD-F5`);
  const id = oid('HOLD-F5');
  const old = await get(M.FlightBooking, id);
  if (old?.status === 'PENDING') await M.Flight.updateOne({ _id: f5._id }, { $inc: { 'cabins.economy.seatCount': 1 } });
  const oldPayment = await get(M.Payment, paymentIdFor(BookingType.FLIGHT, id));
  if (oldPayment?.stripePaymentIntentId) await stripe.paymentIntents.cancel(oldPayment.stripePaymentIntentId).catch(() => undefined);
  await M.FlightBooking.deleteOne({ _id: id });
  const taken = await M.Flight.updateOne(
    { _id: f5._id, status: 'SCHEDULED', 'cabins.economy.seatCount': { $gte: 1 } },
    { $inc: { 'cabins.economy.seatCount': -1 } },
  );
  if (!taken.modifiedCount) throw new Error('F5 has no free Economy seat for HOLD-F5');
  const b: any = await buildFlightBooking('HOLD-F5', 'U7', ['F5']);
  const holdExpiresAt = new Date(Date.now() + minutes(10));
  await put(M.FlightBooking, { ...b, status: 'PENDING', holdExpiresAt, createdAt: new Date() });
  await put(M.Policy, { _id: oid('HOLD-F5:policy'), bookingId: id.toHexString(), bookingType: BookingType.FLIGHT, userId: b.userId, accepted: true, acceptedAt: new Date(), snapshotPolicies: { cancellationTiers: TIERS } });
  const intent = await stripe.paymentIntents.create(
    { amount: Math.round(b.totalPrice * 100), currency: CUR.toLowerCase(), automatic_payment_methods: { enabled: true, allow_redirects: 'never' }, description: 'Triplify evaluation seed HOLD-F5', metadata: { bookingId: id.toHexString(), bookingType: BookingType.FLIGHT, userId: b.userId.toHexString(), seed: 'HOLD-F5' } },
    { idempotencyKey: `triplify-seed:${randomBytes(6).toString('hex')}:HOLD-F5` },
  );
  await put(M.Payment, {
    _id: paymentIdFor(BookingType.FLIGHT, id), bookingId: id.toHexString(), bookingType: BookingType.FLIGHT, userId: b.userId, amount: b.totalPrice,
    currency: CUR, stripePaymentIntentId: intent.id, stripeClientSecret: intent.client_secret ?? 'none', status: PaymentStatus.PENDING,
    policyAccepted: true, policyAcceptedAt: new Date(), createdAt: new Date(),
  });
  log(`HOLD-F5: U7 Pending Payment hold ${b.reference} on F5, expires ${fmtLocal(holdExpiresAt, TZ)}`);
}

/**
 * FX1: fetch today's real rates from FXRatesAPI (key from FXRATES_API_KEY, never printed) and store
 * them in `fx_rates`, the collection FxRatesService reads, so ITN-S05 starts with cached rates.
 */
async function seedFx() {
  const url = new URL(process.env.FXRATES_API_URL?.startsWith('http') ? process.env.FXRATES_API_URL : 'https://api.fxratesapi.com/latest');
  url.searchParams.set('base', 'USD');
  if (process.env.FXRATES_API_KEY) url.searchParams.set('api_key', process.env.FXRATES_API_KEY);
  try {
    const res = await fetch(url.toString(), { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { date?: string; rates?: Record<string, unknown> };
    const rates: Record<string, number> = {};
    for (const [code, value] of Object.entries(data.rates ?? {}))
      if (/^[A-Z]{3}$/.test(code) && typeof value === 'number' && value > 0) rates[code] = value;
    rates.USD = 1;
    if (!rates.EGP) throw new Error('response has no EGP rate');
    const fetchedAt = new Date();
    await mongoose.connection.collection<{ _id: string } & Record<string, any>>('fx_rates').updateOne(
      { _id: 'USD' },
      { $set: { rates, providerDate: data.date ?? fetchedAt.toISOString(), fetchedAt, updatedAt: fetchedAt }, $setOnInsert: { createdAt: fetchedAt } },
      { upsert: true },
    );
    log(`FX1: stored ${Object.keys(rates).length} rates (1 USD = ${rates.EGP} EGP, rate date ${data.date ?? 'today'})`);
  } catch (error) {
    log(`FX1: could not fetch rates (${(error as Error).message}); run --reapply fx later`);
  }
}

const REAPPLY: Record<string, () => Promise<unknown>> = { u4: reapplyU4, s1: reapplyS1, 'hold-f5': reapplyHoldF5, fx: seedFx };

// ------------------------------------------------------------------ EMPTY search, test files, card

async function findEmptySearch() {
  const candidates: [string, string, number][] = [
    [SECOND_AIRPORT, 'CAI', 3], ['CAI', SECOND_AIRPORT, 2], [SECOND_AIRPORT, 'CAI', 2], ['CAI', SECOND_AIRPORT, 3], ['FRA', 'RUH', 4], ['HND', 'CDG', 4],
  ];
  for (const [from, to, n] of candidates)
    if (!(await M.Flight.exists({ departureAirport: from, arrivalAirport: to, departureDate: day(n) })))
      return { from, to, date: day(n) };
  throw new Error('Could not find a route/date without flights for EMPTY');
}

function writeTestFiles() {
  const dir = join(OUT_DIR, 'test-files');
  mkdirSync(dir, { recursive: true });
  const jpg = (name: string) => photo(name, [150, 150, 150]);
  const valid = jpg('area-01.jpg');
  writeFileSync(join(dir, `valid${valid.ext}`), valid.data);
  writeFileSync(join(dir, 'valid.png'), png(800, 500, [40, 120, 200]));
  writeFileSync(join(dir, 'airline-logo.png'), png(256, 256, [120, 40, 160]));
  const hotelPhoto = jpg('area-02.jpg');
  writeFileSync(join(dir, `hotel-photo${hotelPhoto.ext}`), hotelPhoto.data);
  for (let i = 1; i <= 6; i++) {
    const img = jpg(`room-0${i}.jpg`);
    writeFileSync(join(dir, `image-${i}${img.ext}`), img.data);
  }
  // > 5 MB but a genuine JPEG header, so only the size rule rejects it.
  const big = jpg('area-03.jpg');
  writeFileSync(join(dir, `big${big.ext}`), Buffer.concat([big.data, Buffer.alloc(5.5 * 1024 * 1024, 0)]));
  const pdf = '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj ' +
    '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n';
  writeFileSync(join(dir, 'doc.pdf'), pdf);
}

async function writeCard(empty: { from: string; to: string; date: string }) {
  const f = async (k: string) => get(M.Flight, oid(k));
  const zone = (code: string) => REFS.zones.get(code) ?? 'UTC';
  const rows: string[] = [];
  for (const spec of FLIGHTS) {
    const fl: any = await f(spec.key);
    rows.push(`| ${spec.key} | ${fl.flightNumber} | ${spec.airline} | ${fl.departureAirport} → ${fl.arrivalAirport} | ${fmtLocal(fl.departureTimeUtc, zone(fl.departureAirport))} | ${fl.departureTimeUtc.toISOString()} | ${fmtLocal(fl.arrivalTimeUtc, zone(fl.arrivalAirport))} | ${fl.arrivalTimeUtc.toISOString()} | ${fl.status} | ${fl.cabins.economy.seatCount} / ${fl.cabins.business.seatCount} |`);
  }
  const fb = await M.FlightBooking.find({ _id: { $in: ['FB1', 'FB2', 'FB3', 'FB4', 'FB5', 'FB6', 'FB7', 'FB8'].map(oid) } }).lean();
  const hb = await M.HotelBooking.find({ _id: { $in: ['HB1', 'HB2', 'HB3', 'HB4', 'HB5', 'HB6'].map(oid) } }).lean();
  const keyOf = (id: Types.ObjectId, keys: string[]) => keys.find((k) => oid(k).equals(id))!;
  const adminEmail = (process.env.ADMIN_SEED_EMAIL || `admin@${DOMAIN}`).trim().toLowerCase();
  const card = [
    `# Triplify evaluation card, D = ${D}`,
    '',
    `Seeded ${fmtLocal(NOW, TZ)}. Platform currency: **${CUR}**. All seeded accounts use the password \`${PASSWORD}\` (admin: ADMIN_SEED_PASSWORD).`,
    '',
    '## Accounts',
    '| Seed | Name | E-mail | Role | Status | Id |',
    '|---|---|---|---|---|---|',
    `| A1 | admin | ${adminEmail} | ADMIN | ACTIVE | ${ADMIN_ID?.toHexString() ?? ''} |`,
    ...USERS.map((u) => `| ${u.key} | ${u.name} | ${email(u)} | ${u.role} | ${u.status ?? 'ACTIVE'}${u.key === 'U4' ? ' (locked: re-apply)' : ''} | ${oid(u.key).toHexString()} |`),
    '',
    '## Prepared for live steps (not seeded)',
    `- NEW-MOD: ${LIVE.newModEmail} / temporary password \`${LIVE.newModPassword}\``,
    `- ACC-S01 registration: ${LIVE.registrationEmail} / \`${LIVE.registrationPassword}\``,
    `- AL3: "${LIVE.al3.name}", code ${LIVE.al3.code}, logo seed-output/${LIVE.al3.logo}`,
    `- H3: "${LIVE.h3.name}", ${LIVE.h3.address}, ${LIVE.h3.city}, photo seed-output/${LIVE.h3.photo}`,
    '',
    '## Flights (local time at each airport, and UTC)',
    '| Seed | Number | Airline | Route | Departs (local) | Departs (UTC) | Arrives (local) | Arrives (UTC) | Status | Free seats Eco/Bus |',
    '|---|---|---|---|---|---|---|---|---|---|',
    ...rows,
    '',
    `F7 is the time-zone flight: it leaves Cairo late on ${day(6)} and lands in Frankfurt on ${day(7)} local time.`,
    '',
    `**EMPTY search:** ${empty.from} → ${empty.to} on ${empty.date} (no flights).`,
    '',
    '## Bookings',
    '| Seed | Reference | Owner | Status | Total | Notes |',
    '|---|---|---|---|---|---|',
    ...fb.map((b: any) => {
      const k = keyOf(b._id, ['FB1', 'FB2', 'FB3', 'FB4', 'FB5', 'FB6', 'FB7', 'FB8']);
      const note = { FB1: 'never cancel', FB2: 'refunded 100%', FB3: `cancel on D -> 50% = ${b.totalPrice / 2} ${CUR}`, FB7: 'expired, PaymentIntent cancelled', FB8: 'BON-CHG: change F12 -> F13' }[k] ?? '';
      return `| ${k} | ${b.reference} | ${keyOf(b.userId, USERS.map((u) => u.key))} | ${b.status} | ${b.totalPrice} ${b.currency} | ${note} |`;
    }),
    ...hb.map((b: any) => {
      const k = keyOf(b._id, ['HB1', 'HB2', 'HB3', 'HB4', 'HB5', 'HB6']);
      const note = { HB2: 'never cancel', HB4: `cancel on D -> 50% = ${b.totalAmountCents / 200} ${CUR}`, HB6: 'refunded 50%', HB1: 'completed, no review yet' }[k] ?? '';
      return `| ${k} | ${b.reference ?? '(none: never confirmed)'} | ${keyOf(b.userId, USERS.map((u) => u.key))} | ${b.status} | ${b.totalAmountCents / 100} ${b.currency} | ${b.checkInDate} → ${b.checkOutDate} ${note} |`;
    }),
    '',
    '## Bonus',
    `- BON-CHG: log in as U2, open FB8 ${fb.find((b: any) => oid('FB8').equals(b._id))?.reference ?? ''} (F12 Q1108 CAI → FRA ${day(15)} 10:00, seat 10A) and change it to F13 Q1109 (${day(16)} 10:00, same fare). The old seat is cleared; pick a new seat on F13. Single use: restore to repeat.`,
    '- BON-AN: log in as A1 and open the admin analytics (counts, bookings by status, favourites by type, payments minus refunds per currency). U2 has 4 favourites (H1, F1, I2, P2).',
    '- BON-MAIL is not claimed.',
    '',
    '## Content ids',
    ...['I1', 'I2', 'I3', 'I3c', 'I4', 'I5', 'I6', 'I7', 'P1', 'P2', 'P3', 'P5', 'P6', 'P13', 'P14', 'P15', 'P16', 'C1', 'C2', 'C3', 'AL1', 'AL2', 'AL4', 'H1', 'H2', 'H4', 'R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7', 'R8']
      .map((k) => `- ${k}: ${oid(k).toHexString()}`),
    '',
    '## Exchange rates',
    '- FX1: today\'s FXRatesAPI rates are stored in the `fx_rates` collection (base USD, with the rate date). Refresh with `--reapply fx`.',
    '- FXF: set FXRATES_SIMULATE_FAILURE=true (or FXRATES_API_URL to an unreachable URL) in backend/.env and restart the backend: cached rates are then shown as stale, and with no cached rates conversion returns 503. Set it back to false afterwards.',
    '',
    '## Manual',
    '- REN1-REN3 / BUILD: run `npm run build` in frontend/ and save the output.',
    '',
  ].join('\n');
  mkdirSync(OUT_DIR, { recursive: true });
  const path = join(OUT_DIR, `evaluation-card-${D}.md`);
  writeFileSync(path, card);
  log(`Evaluation card: ${path}`);
}

// ------------------------------------------------------------------ check (the "Ready?" column)

async function check(withStripe: boolean) {
  type State = 'READY' | 'NOT YET' | 'MANUAL';
  const results: [string, State, string][] = [];
  const row = async (id: string, fn: () => Promise<string | boolean> | string | boolean) => {
    try {
      const r = await fn();
      results.push([id, 'READY', typeof r === 'string' ? r : '']);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      results.push(msg.startsWith('MANUAL: ') ? [id, 'MANUAL', msg.slice(8)] : [id, 'NOT YET', msg]);
    }
  };
  const must = (cond: unknown, msg: string): true => {
    if (!cond) throw new Error(msg);
    return true;
  };
  const now = new Date();
  const u = (k: string) => get(M.User, oid(k), '+lockedUntil +failedLoginAttempts');
  const fl = (k: string) => get(M.Flight, oid(k));
  const fbk = (k: string) => get(M.FlightBooking, oid(k));
  const hbk = (k: string) => get(M.HotelBooking, oid(k));
  const upcomingConfirmed = async (k: string) =>
    (await M.FlightBooking.countDocuments({ userId: oid(k), status: 'CONFIRMED', lastDeparture: { $gt: now } })) +
    (await M.HotelBooking.countDocuments({ userId: oid(k), status: 'CONFIRMED', checkOutAt: { $gt: now } }));
  const freeNights = async (roomKey: string, from: number, to: number) => {
    const room = await get(M.Room, oid(roomKey));
    must(room, `${roomKey} missing`);
    const nights = stayNights(day(from), day(to));
    const locked = await M.Lock.countDocuments({ roomId: oid(roomKey), night: { $in: nights }, $or: [{ expiresAt: { $exists: false } }, { expiresAt: { $gt: now } }] });
    const inside = nights.every((n) => room.availability.some((r: any) => r.from <= n && n < r.to) && !room.blocked.some((r: any) => r.from <= n && n < r.to));
    return locked === 0 && inside;
  };

  await row('REF', async () => {
    const p = await loadReferences(false);
    must(!p.length, `missing ${p.join(', ')}`);
    return `${await M.City.countDocuments()} cities, ${await M.Airport.countDocuments()} airports, ${await M.Currency.countDocuments()} currencies`;
  });
  await row('CFG', () => {
    must(CUR === 'EGP', `platform currency is ${CUR}, seed list wants EGP`);
    must((process.env.STRIPE_SECRET_KEY ?? '').startsWith('sk_test_'), 'STRIPE_SECRET_KEY is not a test key');
    must(process.env.STRIPE_WEBHOOK_SECRET?.startsWith('whsec_'), 'STRIPE_WEBHOOK_SECRET missing');
    return 'keys present; start `npm run stripe:listen` yourself';
  });
  await row('A1', async () => must(await M.User.exists({ role: UserRole.ADMIN, status: AccountStatus.ACTIVE }), 'no active admin'));
  await row('U1', async () => {
    const x = await u('U1');
    must(x?.status === 'ACTIVE' && x.preferredCurrency === 'EGP', 'not active / currency not EGP');
    must((await fbk('FB1'))?.status === 'CONFIRMED' && (await hbk('HB2'))?.status === 'CONFIRMED', 'FB1 or HB2 not Confirmed');
    return true;
  });
  await row('U2', async () => must((await u('U2'))?.status === 'ACTIVE', 'not active'));
  await row('U3', async () => must((await u('U3'))?.status === 'SUSPENDED', 'not suspended'));
  await row('U4', async () => {
    const x = await u('U4');
    must(x?.lockedUntil && x.lockedUntil > now && x.failedLoginAttempts >= 5, 'not locked: run --reapply u4 right before ACC-S03');
    return `locked for ${Math.round((x!.lockedUntil.getTime() - now.getTime()) / 60000)} more min`;
  });
  await row('U5', async () => {
    must((await u('U5'))?.status === 'ACTIVE', 'not active');
    must((await upcomingConfirmed('U5')) === 0, 'has upcoming bookings');
    must(await M.Post.exists({ _id: oid('P15') }) && await M.Itinerary.exists({ _id: oid('I6'), isPublic: true }) && await M.Comment.exists({ _id: oid('C-U5') }) && await M.Review.exists({ _id: oid('RV1:U5') }), 'P15 / I6 / comment / review missing');
    return true;
  });
  await row('U6', async () => {
    must((await u('U6'))?.status === 'ACTIVE', 'not active');
    must((await fbk('FB4'))?.status === 'CONFIRMED' && await M.Post.exists({ _id: oid('P16'), status: 'PUBLISHED' }), 'FB4 / post missing');
    return true;
  });
  await row('U7', async () => must((await u('U7'))?.status === 'ACTIVE', 'not active'));
  for (const m of ['M1', 'M2', 'M3', 'M4', 'M5'])
    await row(m, async () => {
      const x = await u(m);
      const spec = userById.get(m)!;
      must(x?.status === 'ACTIVE' && x.providerId?.equals(oid(spec.provider!)), 'not active / not assigned');
      return `assigned to ${spec.provider}`;
    });
  await row('NEW-MOD', async () => must(!(await M.User.exists({ email: { $in: [LIVE.newModEmail, LIVE.registrationEmail] } })), 'prepared e-mail already used: restore') && 'unused');
  await row('ACC-LIST', async () => `${await M.User.countDocuments()} accounts`);
  await row('S1', async () => {
    const s = await get(M.Session, oid('S1'));
    must(s && !s.revokedAt && s.lastActivityAt < new Date(now.getTime() - minutes(30)), 'missing: run --reapply s1');
    return `idle ${Math.round((now.getTime() - s.lastActivityAt.getTime()) / 60000)} min`;
  });
  await row('AL1', async () => {
    const a = await get(M.Airline, oid('AL1'));
    must(a?.active && a.logoUrl && a.baggagePolicy?.extraBagPrice === 200 && a.baggagePolicy.maxExtraBagsPerPassenger === 2 && a.cancellationTiers.length === 3, 'policy/logo wrong');
    return true;
  });
  await row('AL2', async () => must((await get(M.Airline, oid('AL2')))?.active, 'inactive'));
  await row('AL4', async () => must((await get(M.Airline, oid('AL4')))?.active, 'inactive: restore'));
  await row('AL3 / H3', async () => must(!(await M.Airline.exists({ $or: [{ name: LIVE.al3.name }, { code: LIVE.al3.code }] })) && !(await M.Hotel.exists({ name: LIVE.h3.name })), 'already created: restore') && 'unused');
  await row('F1', async () => { const x = await fl('F1'); must(x?.status === 'SCHEDULED' && x.cabins.economy.seatCount >= 10 && x.departureDate === day(5), 'wrong state'); return `${x.cabins.economy.seatCount} Economy seats`; });
  await row('F2', async () => { const x = await fl('F2'); must(x?.status === 'SCHEDULED' && x.cabins.economy.seatCount >= 10, 'wrong state'); return true; });
  await row('F3', async () => { const x = await fl('F3'); must(x?.status === 'SCHEDULED' && x.cabins.economy.seatCount === 1, `Economy seats ${x?.cabins.economy.seatCount}`); return true; });
  await row('F4', async () => { const x = await fl('F4'); must(x?.status === 'SCHEDULED' && (await fbk('FB1'))?.status === 'CONFIRMED' && (await fbk('FB3'))?.status === 'CONFIRMED', 'FB1/FB3 not confirmed'); return true; });
  await row('F5', async () => { const x = await fl('F5'); must(x?.status === 'SCHEDULED' && (await fbk('FB5'))?.status === 'CONFIRMED', 'not scheduled / FB5 not confirmed'); return true; });
  await row('HOLD-F5', async () => {
    const b = await fbk('HOLD-F5');
    must(b?.status === 'PENDING' && b.holdExpiresAt > now, 'no live hold: run --reapply hold-f5 right before FLT-S08');
    return `expires in ${Math.round((b.holdExpiresAt.getTime() - now.getTime()) / 60000)} min`;
  });
  await row('F6', async () => must((await fl('F6'))?.status === 'DEPARTED' && (await fbk('FB6'))?.status === 'CONFIRMED', 'wrong state'));
  await row('F7', async () => { const x = await fl('F7'); must(REFS.zones.get(x.departureAirport) !== REFS.zones.get(x.arrivalAirport), 'same zone'); return `${x.departureAirport}→${x.arrivalAirport}`; });
  await row('F8', async () => must((await fl('F8'))?.airlineId.equals(oid('AL2')), 'missing'));
  await row('F9', async () => must((await fl('F9'))?.status === 'SCHEDULED' && (await fbk('FB4'))?.status === 'CONFIRMED', 'wrong state'));
  await row('F10 / F11', async () => must((await fl('F10'))?.departureDate === day(5) && (await fl('F11'))?.departureDate === day(8), 'wrong dates'));
  for (const [k, s] of [['FB1', 'CONFIRMED'], ['FB2', 'CANCELLED'], ['FB3', 'CONFIRMED'], ['FB4', 'CONFIRMED'], ['FB5', 'CONFIRMED'], ['FB6', 'CONFIRMED'], ['FB7', 'EXPIRED']])
    await row(k, async () => must((await fbk(k))?.status === s, `not ${s}`));
  await row('EMPTY', async () => {
    const e = await meta().findOne({ _id: 'evaluation' });
    must(e?.empty && !(await M.Flight.exists({ departureAirport: e.empty.from, arrivalAirport: e.empty.to, departureDate: e.empty.date })), 'route now has flights');
    return `${e!.empty.from}→${e!.empty.to} ${e!.empty.date}`;
  });
  await row('H1', async () => must((await M.Room.countDocuments({ hotelId: oid('H1') })) === 8 && (await get(M.Hotel, oid('H1')))?.images.length === 3, 'rooms/photos'));
  await row('H2', async () => must(!(await M.Review.exists({ hotelId: oid('H2') })) && await freeNights('H2R1', 5, 8) && await freeNights('H2R2', 5, 8), 'reviews or rooms taken'));
  await row('H4', async () => must(await freeNights('H4R1', 7, 9), 'rooms taken'));
  for (const r of ['R1', 'R2', 'R3'])
    await row(r, async () => must(await freeNights(r, 5, 8), `not free ${day(5)} to ${day(8)}`));
  await row('R4', async () => must((await hbk('HB5'))?.status === 'CONFIRMED', 'HB5 not confirmed'));
  await row('R5', async () => must(!(await freeNights('R5', 5, 8)), 'not blocked'));
  await row('R6', async () => must(await M.Room.exists({ _id: oid('R6') }) && !(await M.HotelBooking.exists({ 'rooms.roomId': oid('R6') })), 'missing or reserved'));
  await row('R7', async () => must(await M.HotelBooking.exists({ _id: oid('HB1'), 'rooms.roomId': oid('R7') }), 'HB1 missing'));
  await row('R8', async () => must((await hbk('HB4'))?.status === 'CONFIRMED', 'HB4 not confirmed'));
  for (const [k, s] of [['HB1', 'COMPLETED'], ['HB2', 'CONFIRMED'], ['HB3', 'EXPIRED'], ['HB4', 'CONFIRMED'], ['HB5', 'CONFIRMED'], ['HB6', 'CANCELLED']])
    await row(k, async () => must((await hbk(k))?.status === s, `not ${s}`));
  await row('HB1 review', async () => must(!(await M.Review.exists({ bookingId: oid('HB1') })), 'U1 already reviewed HB1: restore'));
  await row('RV1', async () => {
    const n = await M.Review.countDocuments({ hotelId: oid('H1'), hidden: false });
    must(n >= 11, `${n} visible reviews`);
    return `${n} visible`;
  });
  await row('STR', async () => {
    const pays = await M.Payment.find({ bookingId: { $in: ['FB1', 'FB2', 'FB3', 'FB4', 'FB5', 'FB6', 'HB1', 'HB2', 'HB4', 'HB5', 'HB6'].map((k) => oid(k).toHexString()) } }).lean();
    must(pays.length === 11 && pays.every((p: any) => /^pi_/.test(p.stripePaymentIntentId)), 'missing payments');
    must(await M.Refund.exists({ status: 'SUCCEEDED', stripeRefundId: /^re_/ }), 'no refund');
    if (withStripe) {
      if (!stripe) preflightStripe();
      for (const p of pays) {
        const pi = await stripe.paymentIntents.retrieve(p.stripePaymentIntentId);
        must(pi.status === 'succeeded', `${p.stripePaymentIntentId} is ${pi.status}`);
      }
      return `${pays.length} PaymentIntents verified with Stripe`;
    }
    return `${pays.length} payments (add --stripe to verify with Stripe)`;
  });
  await row('I1', async () => { const i = await get(M.Itinerary, oid('I1')); must(i && !i.isPublic && i.days.length === 4 && i.startDate === day(5) && i.days.every((d: any) => d.activities.length), 'wrong'); return true; });
  await row('I2', async () => { const i = await get(M.Itinerary, oid('I2')); must(i?.isPublic && /Nile/.test(i.title) && i.days.length === 5 && i.transportCosts.length, 'wrong'); return true; });
  await row('I3 / I3c', async () => { const i = await get(M.Itinerary, oid('I3')); must(i?.days.length === 60 && await M.Itinerary.exists({ _id: oid('I3c'), 'clonedFrom.itineraryId': oid('I3') }), 'wrong'); return true; });
  await row('I4', async () => {
    const i = await get(M.Itinerary, oid('I4'));
    const total = i.days.flatMap((d: any) => [...d.budgets.map((b: any) => b.amount), ...d.activities.map((a: any) => a.cost ?? 0)]).reduce((a: number, b: number) => a + b, 0) + i.transportCosts.reduce((a: number, t: any) => a + t.cost, 0);
    must(total === 4500, `total ${total}`);
    return '4,500 EGP';
  });
  await row('I5', async () => must(await M.Itinerary.exists({ _id: oid('I5'), 'days.activities.currency': 'USD' }), 'missing'));
  await row('I6 / I7', async () => must(await M.Itinerary.exists({ _id: oid('I6'), isPublic: true, hidden: false }) && await M.Itinerary.exists({ _id: oid('I7'), isPublic: true, hidden: false }), 'not public / hidden'));
  await row('FX1', async () => {
    const fx = await mongoose.connection.collection<{ _id: string } & Record<string, any>>('fx_rates').findOne({ _id: 'USD' });
    must(fx?.rates?.EGP && fx?.rates?.USD, 'no stored rates: run --reapply fx');
    must(moment(fx!.fetchedAt).tz(TZ).format('YYYY-MM-DD') === moment.tz(TZ).format('YYYY-MM-DD'), 'stored rates are not from today: run --reapply fx');
    return `1 USD = ${fx!.rates.EGP} EGP, rate date ${fx!.providerDate}`;
  });
  await row('FXF', () => 'set FXRATES_SIMULATE_FAILURE=true in backend/.env and restart to demonstrate');
  await row('P1', async () => must(await M.Post.exists({ _id: oid('P1'), status: 'DRAFT' }), 'missing'));
  await row('P2', async () => must(await M.Post.exists({ _id: oid('P2'), status: 'PUBLISHED', hidden: false, tags: { $all: ['egypt', 'nile'] } }), 'missing'));
  await row('P4-P14', async () => {
    const ids = Array.from({ length: 11 }, (_, i) => oid(`P${i + 4}`));
    const visible = await M.Post.countDocuments({ _id: { $in: ids }, status: 'PUBLISHED', hidden: false, tags: 'luxor' });
    must(visible === 11, `${visible} of 11 visible (REP1/MOD1 act on P5/P6: restore)`);
    return true;
  });
  await row('C1 / L1', async () => must(await M.Comment.exists({ _id: oid('C1'), hidden: false }) && await M.Like.exists({ postId: oid('P2'), userId: oid('U2') }), 'missing'));
  await row('REP1-REP4', async () => { const n = await M.Report.countDocuments({ _id: { $in: ['REP1', 'REP2', 'REP3', 'REP4'].map(oid) }, status: 'OPEN' }); must(n === 4, `${n} open`); return true; });
  await row('MOD1', async () => must(await M.Post.exists({ _id: oid('P6'), hidden: false }) && await M.Comment.exists({ _id: oid('C3'), hidden: false }) && !(await M.Report.exists({ targetId: { $in: [oid('P6').toHexString(), oid('C3').toHexString()] } })), 'P6/C3 moderated or reported'));
  await row('LOG1', async () => { const n = await M.Audit.countDocuments(); must(n >= 3, `${n} entries`); return `${n} entries`; });
  await row('NOT1', async () => {
    const types = await M.Notification.distinct('type', { userId: oid('U1'), read: false });
    must(['BOOKING_CONFIRMED', 'BOOKING_CANCELLED', 'FLIGHT_SCHEDULE_CHANGED'].every((t) => types.includes(t)), `unread types: ${types.join(', ')}`);
    return true;
  });
  await row('IMG', () => {
    const dir = join(OUT_DIR, 'test-files');
    must(['valid.png', 'doc.pdf', 'airline-logo.png'].every((f) => existsSync(join(dir, f))), 'run a full seed to write them');
    return 'seed-output/test-files';
  });

  await row('BON-CHG', async () => {
    const b = await fbk('FB8');
    const [from, to] = [await fl('F12'), await fl('F13')];
    must(b?.status === 'CONFIRMED' && b.legs[0].flightId.equals(oid('F12')), 'FB8 not Confirmed on F12 (already changed: restore)');
    must(to?.status === 'SCHEDULED' && to.cabins.economy.seatCount >= 1 && to.airlineId.equals(from.airlineId)
      && to.cabins.economy.price === from.cabins.economy.price && to.seatMaps?.economy?.length, 'F13 not a valid replacement');
    return `FB8 ${b.reference}: F12 seat ${b.legs[0].selectedSeats?.join(',') || '-'} -> F13`;
  });
  await row('BON-AN', async () => {
    const n = await M.Favourite.countDocuments({ _id: { $in: FAVOURITES.map(([k]) => oid(k)) } });
    must(n === FAVOURITES.length, `${n} of ${FAVOURITES.length} favourites`);
    return `admin analytics; ${n} favourites (U2)`;
  });
  await row('REN / BUILD', () => { throw new Error('MANUAL: run `npm run build` in frontend/ and save the output'); });
  await row('stripe listen', () => { throw new Error('MANUAL: keep `npm run stripe:listen` running and the Stripe dashboard open'); });
  const width = Math.max(...results.map(([id]) => id.length));
  for (const [id, state, detail] of results) log(`${state.padEnd(7)}  ${id.padEnd(width)}  ${detail}`);
  const label = { READY: 'Yes', 'NOT YET': 'No', MANUAL: 'Manual' };
  const md = ['| Seed ID | Ready? | Detail |', '|---|---|---|', ...results.map(([id, state, d]) => `| ${id} | ${label[state]} | ${d.replace(/\|/g, '/')} |`)].join('\n');
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(join(OUT_DIR, `ready-${D}.md`), `# Ready? check ${fmtLocal(new Date(), TZ)}, D = ${D}\n\n${md}\n`);
  const failed = results.filter(([, state]) => state === 'NOT YET').length;
  const manual = results.filter(([, state]) => state === 'MANUAL').length;
  log(`\n${results.length - failed - manual}/${results.length} rows ready, ${manual} manual, ${failed} not yet (seed-output/ready-${D}.md)`);
  return failed;
}

// ------------------------------------------------------------------ main

async function seedAll() {
  preflightStripe();
  await loadReferences(true);
  const today = moment.tz(TZ).format('YYYY-MM-DD');
  const ahead = moment.tz(D, 'YYYY-MM-DD', TZ).diff(moment.tz(today, 'YYYY-MM-DD', TZ), 'days');
  if ((ahead < 0 || ahead > 3) && !process.argv.includes('--force'))
    throw new Error(`D (${D}) must be between today (${today}) and 3 days ahead, so "past" rows are really in the past (--force to override)`);
  await wipe();
  await seedAccounts();
  await seedAirlines();
  await seedFlights();
  await seedHotels();
  await seedFlightBookings();
  await seedHotelBookings();
  await seedItineraries();
  await seedBlog();
  await seedAdminData();
  await seedBonus();
  const empty = await findEmptySearch();
  await meta().replaceOne({ _id: 'evaluation' }, { date: D, empty, seededAt: new Date(), currency: CUR }, { upsert: true });
  await reapplyU4();
  await reapplyS1();
  await reapplyHoldF5();
  await seedFx();
  writeTestFiles();
  await writeCard(empty);
}

async function run() {
  const args = process.argv.slice(2);
  const opt = (name: string) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
  };
  await connect();
  try {
    const stored = await meta().findOne({ _id: 'evaluation' });
    if (args.includes('--wipe')) {
      await loadReferences(false);
      await wipe();
      await meta().deleteOne({ _id: 'evaluation' });
      return;
    }
    D = parseDate(opt('--date') ?? stored?.date);
    if (args.includes('--check')) {
      await loadReferences(false);
      process.exitCode = (await check(args.includes('--stripe'))) ? 1 : 0;
      return;
    }
    if (args.includes('--reapply')) {
      await loadReferences(false);
      const which = (opt('--reapply') ?? '').toLowerCase();
      const list = which && !which.startsWith('--') ? which.split(',') : Object.keys(REAPPLY);
      for (const name of list) {
        if (!REAPPLY[name]) throw new Error(`--reapply takes ${Object.keys(REAPPLY).join(', ')}`);
        await REAPPLY[name]();
      }
      return;
    }
    if (!opt('--date')) throw new Error('A full seed needs --date YYYY-MM-DD');
    await seedAll();
    log('');
    await check(false);
  } finally {
    await mongoose.disconnect();
  }
}

run().catch((error: unknown) => {
  console.error(`Evaluation seed failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
