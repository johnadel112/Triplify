import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

/**
 * ITN-18: the last exchange rates fetched from FXRatesAPI, kept in the database with their rate
 * date so a restart reuses today's rates instead of calling the provider again, and so the cached
 * rates can be shown in a database viewer. One document per base currency (always USD).
 */
@Schema({ collection: 'fx_rates', timestamps: true })
export class FxRate {
  /** Base currency of the rates (the provider is called with base=USD). */
  @Prop({ type: String, required: true }) _id!: string;

  /** Units of each currency per 1 unit of the base currency. */
  @Prop({ type: Map, of: Number, required: true }) rates!: Map<string, number>;

  /** The provider's rate date. */
  @Prop({ type: String, required: true }) providerDate!: string;

  /** When the backend fetched these rates. */
  @Prop({ type: Date, required: true }) fetchedAt!: Date;
}

export type FxRateDocument = HydratedDocument<FxRate>;
export const FxRateSchema = SchemaFactory.createForClass(FxRate);
