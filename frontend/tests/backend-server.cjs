// Disposable integration server only. Never reads the project's backend .env.
/* eslint-disable @typescript-eslint/no-require-imports -- Load the existing CommonJS Nest build with its own dependencies. */
const { createRequire } = require("node:module");
const { resolve } = require("node:path");
const { randomBytes } = require("node:crypto");
const backend = createRequire(resolve(__dirname, "../../backend/package.json"));
backend("reflect-metadata");
const { MongoMemoryReplSet } = backend("mongodb-memory-server");
const { NestFactory } = backend("@nestjs/core");
const { getModelToken } = backend("@nestjs/mongoose");
const { hash } = backend("bcryptjs");
async function main() {
  const mongo = await MongoMemoryReplSet.create({
    replSet: { count: 1 },
    binary: { version: "7.0.24" },
  });
  Object.assign(process.env, {
    NODE_ENV: "test",
    MONGODB_URI: mongo.getUri(),
    MONGODB_DIRECT_HOSTS: "",
    MONGODB_REPLICA_SET: "",
    MONGODB_DNS_SERVERS: "",
    JWT_ACCESS_SECRET: randomBytes(48).toString("hex"),
    FRONTEND_URL: "http://localhost:3001",
    COOKIE_SECURE: "false",
    COOKIE_SAME_SITE: "lax",
    MAIL_MODE: "disabled",
    MEDIA_STORAGE: "local",
    STRIPE_SECRET_KEY: "",
    STRIPE_WEBHOOK_SECRET: "",
  });
  const { AppModule } = backend("./dist/src/app.module.js");
  const { configureApp } = backend("./dist/src/bootstrap.js");
  const app = await NestFactory.create(AppModule, { logger: false });
  configureApp(app);
  await app.init();
  const model = (name) => app.get(getModelToken(name));
  const passwordHash = await hash("Disposable12345", 12);
  const traveler = await model("User").create({
    _id: "000000000000000000000101",
    name: "Demo Traveler",
    email: "traveler@example.test",
    passwordHash,
    role: "USER",
  });
  await model("User").create({
    name: "Demo Administrator",
    email: "admin@example.test",
    passwordHash,
    role: "ADMIN",
  });
  await model("User").create({
    name: "Suspended Traveler",
    email: "suspended@example.test",
    passwordHash,
    role: "USER",
    status: "SUSPENDED",
  });
  await model("User").create({
    name: "Locked Traveler",
    email: "locked@example.test",
    passwordHash,
    role: "USER",
    lockedUntil: new Date(Date.now() + 3600000),
  });
  await model("Currency").create([
    { code: "USD", name: "US Dollar", symbol: "$", minorUnits: 2 },
    { code: "EUR", name: "Euro", symbol: "€", minorUnits: 2 },
  ]);
  // Official reference data (airports, cities, countries) for flight and hotel search.
  const reference = backend("./dist/src/reference-data/seed-data.js");
  await model("Country").insertMany(reference.countries);
  await model("City").insertMany(reference.cities);
  await model("Airport").insertMany(reference.airports);
  await model("AirlineProfile").create({
    _id: "000000000000000000000201",
    name: "Demo Airline",
    code: "DX",
    active: true,
    baggagePolicy: { extraBagPrice: 30, maxExtraBagsPerPassenger: 2 },
    cancellationTiers: [
      { daysBefore: 7, refundPercentage: 100 },
      { daysBefore: 0, refundPercentage: 0 },
    ],
  });
  // A searchable round trip for the flight booking flow (FLT-11..FLT-22).
  for (const [flightNumber, from, to, dep, arr] of [
    ["DX201", "CAI", "FRA", "2027-06-10T08:00:00Z", "2027-06-10T12:20:00Z"],
    ["DX202", "FRA", "CAI", "2027-06-17T14:00:00Z", "2027-06-17T18:10:00Z"],
  ]) {
    await model("Flight").create({
      airlineId: "000000000000000000000201",
      flightNumber,
      departureAirport: from,
      arrivalAirport: to,
      departureTimeUtc: new Date(dep),
      arrivalTimeUtc: new Date(arr),
      departureDate: dep.slice(0, 10),
      cabins: { economy: { seatCount: 50, price: 280, freeBags: 1, maxBagWeightKg: 23 } },
      currency: "USD",
    });
  }
  // A hotel with bookable rooms for the hotel booking flow (HTL-02..HTL-18).
  const hotel = await model("Hotel").create({
    name: "Demo Nile Hotel",
    description: "Seeded hotel for the booking demonstration.",
    city: "Cairo",
    country: "EG",
    address: "1 Corniche El Nil",
    starClass: 4,
    amenities: ["Wi-Fi", "Pool"],
    timeZone: "Africa/Cairo",
    checkInTime: "15:00",
    checkOutTime: "11:00",
    cancellationTiers: [{ daysBefore: 7, refundPercentage: 100 }],
    active: true,
    verified: true,
  });
  for (const [number, type, beds, maxOccupancy, pricePerNight] of [
    ["101", "Double", 1, 2, 120],
    ["201", "Family suite", 3, 4, 220],
  ]) {
    await model("Room").create({
      hotelId: hotel._id,
      name: `Room ${number}`,
      nameKey: `room ${number}`,
      number,
      numberKey: number,
      type,
      beds,
      maxOccupancy,
      pricePerNight,
      availability: [{ from: "2027-01-01", to: "2027-12-31" }],
    });
  }
  const departure = new Date("2027-06-01T12:00:00Z");
  const arrival = new Date("2027-06-01T16:00:00Z");
  const flight = await model("Flight").create({
    airlineId: "000000000000000000000201",
    flightNumber: "DX101",
    departureAirport: "CAI",
    arrivalAirport: "FRA",
    departureTimeUtc: departure,
    arrivalTimeUtc: arrival,
    departureDate: "2027-06-01",
    cabins: { economy: { seatCount: 100, price: 250 } },
    currency: "USD",
  });
  await model("FlightBooking").create({
    userId: traveler._id,
    reference: "DEMO-INSPECT-01",
    status: "CONFIRMED",
    legs: [
      {
        flightId: flight._id,
        flightNumber: "DX101",
        cabinClass: "economy",
        departureAirport: "CAI",
        arrivalAirport: "FRA",
        departureTime: departure,
        arrivalTime: arrival,
        farePerSeat: 250,
        baggageCost: 0,
        legTotal: 250,
      },
    ],
    passengers: [],
    seatCount: 1,
    currency: "USD",
    totalPrice: 250,
    firstDeparture: departure,
    lastDeparture: departure,
  });
  const post = await model("BlogPost").create({
    authorId: traveler._id,
    title: "Demonstration travel journal",
    body: "Seeded content for the moderation demonstration.",
    status: "PUBLISHED",
  });
  await model("Report").create({
    reporterId: traveler._id,
    targetType: "POST",
    targetId: String(post._id),
    reason: "Demonstration report for administrator review",
    status: "OPEN",
  });
  const checkoutTraveler = await model("User").create({
    _id: "000000000000000000000102",
    name: "Checkout Traveler",
    email: "checkout-traveler@example.test",
    passwordHash,
    role: "USER",
  });
  const checkoutFlightBooking = await model("FlightBooking").create({
    userId: checkoutTraveler._id,
    reference: "DEMO-FLT-02",
    status: "CONFIRMED",
    legs: [
      {
        flightId: flight._id,
        flightNumber: "DX101",
        cabinClass: "economy",
        departureAirport: "CAI",
        arrivalAirport: "FRA",
        departureTime: new Date("2027-07-01T12:00:00Z"),
        arrivalTime: new Date("2027-07-01T16:00:00Z"),
        farePerSeat: 220,
        baggageCost: 30,
        legTotal: 250,
      },
    ],
    passengers: [
      {
        firstName: "Divan",
        lastName: "Kamel",
        dateOfBirth: new Date("2001-01-01T00:00:00Z"),
        passportNumber: "A1234567",
        type: "adult",
        extraBaggageKg: 0,
        extraBags: 1,
      },
    ],
    seatCount: 1,
    currency: "USD",
    totalPrice: 250,
    firstDeparture: new Date("2027-07-01T12:00:00Z"),
    lastDeparture: new Date("2027-07-01T12:00:00Z"),
    cancellationPolicy: [
      { hoursBeforeDeparture: 48, refundPercentage: 100 },
      { hoursBeforeDeparture: 12, refundPercentage: 50 },
    ],
    baggagePolicy: {
      extraBagPrice: 30,
      maxExtraBagsPerPassenger: 2,
      legs: [
        {
          flightId: String(flight._id),
          cabinClass: "economy",
          freeBags: 1,
          maxBagWeightKg: 23,
        },
      ],
    },
    confirmedAt: new Date(),
  });
  await model("Notification").create([
    {
      userId: checkoutTraveler._id,
      title: "Flight Booking Confirmed",
      message: "Flight booking DEMO-FLT-02 is confirmed.",
      type: "BOOKING_CONFIRMED",
      read: false,
      metadata: {
        bookingId: String(checkoutFlightBooking._id),
        bookingType: "FLIGHT",
        reference: "DEMO-FLT-02",
      },
    },
    {
      userId: checkoutTraveler._id,
      title: "Account verified",
      message: "Your traveler account is active and ready for bookings.",
      type: "ACCOUNT_STATUS_CHANGED",
      read: false,
    },
  ]);
  // Bonus features (tests/bonus-features.spec.ts) use their own accounts and
  // records so they never change data the other specs rely on.
  await model("User").create([
    {
      name: "Demo Airline Moderator",
      email: "airline-mod@example.test",
      passwordHash,
      role: "AIRLINE_MODERATOR",
      providerId: "000000000000000000000201",
      providerType: "AIRLINE",
    },
    {
      name: "Demo Hotel Moderator",
      email: "hotel-mod@example.test",
      passwordHash,
      role: "HOTEL_MODERATOR",
      providerId: hotel._id,
      providerType: "HOTEL",
    },
  ]);
  const bonusTraveler = await model("User").create({
    _id: "000000000000000000000103",
    name: "Bonus Traveler",
    email: "bonus-traveler@example.test",
    passwordHash,
    role: "USER",
  });
  // FLT-28: a flight without bookings, so its seat maps can still change.
  await model("Flight").create({
    _id: "000000000000000000000301",
    airlineId: "000000000000000000000201",
    flightNumber: "DX301",
    departureAirport: "CAI",
    arrivalAirport: "ATH",
    departureTimeUtc: new Date("2027-08-01T08:00:00Z"),
    arrivalTimeUtc: new Date("2027-08-01T10:00:00Z"),
    departureDate: "2027-08-01",
    cabins: {
      business: { seatCount: 4, price: 600 },
      economy: { seatCount: 12, price: 200 },
    },
    currency: "USD",
  });
  // FLT-27: a confirmed booking and a same-route, same-fare alternative two days later.
  const changeFlights = [];
  for (const [flightNumber, dep, arr] of [
    ["DX121", "2027-07-01T09:00:00Z", "2027-07-01T13:20:00Z"],
    ["DX122", "2027-07-03T09:00:00Z", "2027-07-03T13:20:00Z"],
  ]) {
    changeFlights.push(
      await model("Flight").create({
        airlineId: "000000000000000000000201",
        flightNumber,
        departureAirport: "CAI",
        arrivalAirport: "FRA",
        departureTimeUtc: new Date(dep),
        arrivalTimeUtc: new Date(arr),
        departureDate: dep.slice(0, 10),
        cabins: { economy: { seatCount: 40, price: 220, freeBags: 1, maxBagWeightKg: 23 } },
        currency: "USD",
      }),
    );
  }
  await model("FlightBooking").create({
    userId: bonusTraveler._id,
    reference: "DEMO-CHANGE-01",
    status: "CONFIRMED",
    legs: [
      {
        flightId: changeFlights[0]._id,
        flightNumber: "DX121",
        cabinClass: "economy",
        departureAirport: "CAI",
        arrivalAirport: "FRA",
        departureTime: changeFlights[0].departureTimeUtc,
        arrivalTime: changeFlights[0].arrivalTimeUtc,
        farePerSeat: 220,
        baggageCost: 0,
        legTotal: 220,
      },
    ],
    passengers: [
      {
        firstName: "Bonus",
        lastName: "Traveler",
        dateOfBirth: new Date("1995-05-05T00:00:00Z"),
        passportNumber: "B7654321",
        type: "adult",
        extraBaggageKg: 0,
        extraBags: 0,
      },
    ],
    seatCount: 1,
    currency: "USD",
    totalPrice: 220,
    firstDeparture: changeFlights[0].departureTimeUtc,
    lastDeparture: changeFlights[0].departureTimeUtc,
    cancellationPolicy: [{ hoursBeforeDeparture: 48, refundPercentage: 100 }],
    baggagePolicy: {
      extraBagPrice: 30,
      maxExtraBagsPerPassenger: 2,
      legs: [{ flightId: String(changeFlights[0]._id), cabinClass: "economy", freeBags: 1, maxBagWeightKg: 23 }],
    },
    confirmedAt: new Date(),
  });
  // ITN-27, BLG-13: a private and a public itinerary for the bonus traveler.
  await model("Itinerary").create([
    {
      userId: bonusTraveler._id,
      title: "Bonus private trip",
      countries: ["DE"],
      startDate: "2027-07-01",
      isPublic: false,
      days: [{ dayNumber: 1, date: "2027-07-01", cityCode: "FRA", cityName: "Frankfurt" }],
    },
    {
      userId: bonusTraveler._id,
      title: "Bonus public Frankfurt weekend",
      countries: ["DE"],
      startDate: "2027-07-01",
      isPublic: true,
      days: [{ dayNumber: 1, date: "2027-07-01", cityCode: "FRA", cityName: "Frankfurt" }],
    },
  ]);
  await model("BlogPost").create({
    authorId: bonusTraveler._id,
    title: "Bonus Frankfurt story",
    body: "A weekend by the Main river.",
    status: "PUBLISHED",
  });
  // HTL-26: a guest review of the hotel the hotel moderator manages.
  await model("Review").create({
    bookingId: "000000000000000000000901",
    hotelId: hotel._id,
    userId: bonusTraveler._id,
    rating: 4,
    text: "Lovely Nile view, slow check-in.",
  });
  const port = Number(process.env.TRIPLIFY_E2E_API_PORT ?? 3000);
  await app.listen(port, "127.0.0.1");
  process.stdout.write(`Disposable Nest API ready on ${port}\n`);
  const stop = async () => {
    await app.close();
    await mongo.stop();
    process.exit(0);
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}
main().catch((error) => {
  process.stderr.write(String(error.message));
  process.exit(1);
});
