import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  Airport,
  AirportSchema,
  City,
  CitySchema,
  Country,
  CountrySchema,
  Currency,
  CurrencySchema,
} from '../reference-data/reference.schema';
import { User, UserSchema } from '../users/user.schema';
import { ActivitiesController } from './activities.controller';
import { BudgetsController } from './budgets.controller';
import { FxRatesService } from './fx-rates.service';
import { FxRate, FxRateSchema } from './fx-rate.schema';
import { ItinerariesController } from './itineraries.controller';
import { Itinerary, ItinerarySchema } from './itineraries.schema';
import { ItinerariesService } from './itineraries.service';
import { TransportCostsController } from './transport-costs.controller';
import { HotelsModule } from '../hotels/hotels.module';
import { FlightsModule } from '../flights/flights.module';

@Module({
  imports: [
    HotelsModule,
    FlightsModule,
    MongooseModule.forFeature([
      { name: Itinerary.name, schema: ItinerarySchema },
      { name: User.name, schema: UserSchema },
      { name: City.name, schema: CitySchema },
      { name: Country.name, schema: CountrySchema },
      { name: Airport.name, schema: AirportSchema },
      { name: Currency.name, schema: CurrencySchema },
      { name: FxRate.name, schema: FxRateSchema },
    ]),
  ],
  controllers: [
    ItinerariesController,
    ActivitiesController,
    BudgetsController,
    TransportCostsController,
  ],
  providers: [ItinerariesService, FxRatesService],
  exports: [ItinerariesService, FxRatesService],
})
export class ItinerariesModule {}
