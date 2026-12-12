import { getModelToken } from '@nestjs/mongoose';
import { seedContext } from './seed-context';
import {
  Airport,
  Attraction,
  City,
  Country,
  Currency,
} from '../src/reference-data/reference.schema';
import { seedReference } from '../src/database/seeding';
import {
  airports,
  attractions,
  cities,
  countries,
  currencies,
} from '../src/reference-data/seed-data';
async function run() {
  const app = await seedContext();
  try {
    await seedReference({
      countries: app.get(getModelToken(Country.name)),
      cities: app.get(getModelToken(City.name)),
      airports: app.get(getModelToken(Airport.name)),
      currencies: app.get(getModelToken(Currency.name)),
      attractions: app.get(getModelToken(Attraction.name)),
    });
    console.log(
      `Reference dataset v3 seeded (${countries.length} countries, ${cities.length} cities, ${airports.length} airports, ${currencies.length} currencies, ${attractions.length} attractions)`,
    );
  } finally {
    await app.close();
  }
}
run().catch(() => {
  console.error('Reference seed failed; check configuration and database availability');
  process.exitCode = 1;
});
