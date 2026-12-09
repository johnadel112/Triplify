import { ConfigService } from '@nestjs/config';
import { Model, Types } from 'mongoose';
import { NotificationsService } from '../notifications/notifications.service';
import { BookingPaymentSource } from './booking-payment-source';
import { BookingType, PaymentStatus } from './payments.constants';
import { Payment, PolicyAcceptance, Refund } from './payments.schema';
import { PaymentsService } from './payments.service';
import { RefundsService } from './refunds.service';
import { FlightBookingsService } from '../flight-bookings/flight-bookings.service';
import { RefundBookingSource } from './refund-booking-source';

describe('Payment provider failures and server pricing', () => {
  const userId = new Types.ObjectId().toString();
  const bookingId = new Types.ObjectId().toString();
  const config = new ConfigService({ STRIPE_SECRET_KEY: 'sk_test_local_fixture' });
  const notify = jest.fn();

  it('ignores client amount and never persists a fabricated intent after provider failure', async () => {
    const save = jest.fn();
    const paymentModel = jest.fn().mockImplementation((data: object) => ({ ...data, save, id: 'payment' }));
    Object.assign(paymentModel, { findOne: jest.fn().mockResolvedValue(null) });
    const create = jest.fn().mockRejectedValue(new Error('provider unavailable'));
    const service = new PaymentsService(
      paymentModel as unknown as Model<Payment>,
      { findOne: jest.fn().mockResolvedValue({ acceptedAt: new Date() }) } as unknown as Model<PolicyAcceptance>,
      config, { createNotification: notify } as unknown as NotificationsService,
      { payable: jest.fn().mockResolvedValue({ amountCents: 12345, currency: 'USD' }) } as unknown as BookingPaymentSource,
      {} as FlightBookingsService,
    );
    Object.assign(service, { stripe: { paymentIntents: { create } } });
    const dto = { bookingId, bookingType: BookingType.FLIGHT, amount: 0.01 };
    await expect(service.createPayment(userId, dto)).rejects.toThrow('Payment provider could not create a payment');
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ amount: 12345, currency: 'usd' }), { idempotencyKey: `booking:FLIGHT:${bookingId}` });
    expect(paymentModel).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();

    create.mockResolvedValue({ id: 'pi_provider', client_secret: 'provider_secret' });
    await expect(service.createPayment(userId, dto)).resolves.toMatchObject({ amount: 123.45, clientSecret: 'provider_secret' });
    expect(save).toHaveBeenCalledTimes(1);
  });

  describe('getPayment reconciles a pending payment with Stripe (no webhook needed)', () => {
    function setup(intent: object) {
      const _id = new Types.ObjectId();
      const payment = {
        _id, id: _id.toHexString(), bookingId, bookingType: BookingType.FLIGHT, userId: new Types.ObjectId(userId),
        amount: 123.45, currency: 'USD', status: PaymentStatus.PENDING, stripePaymentIntentId: 'pi_poll', retryCount: 0,
      };
      const stored = { ...payment };
      const updateOne = jest.fn().mockImplementation(async (_f, update: { $set: object }) => { Object.assign(stored, update.$set); return { modifiedCount: 1 }; });
      const paymentModel = {
        findById: jest.fn().mockImplementation(async () => ({ ...stored })),
        findOne: jest.fn().mockImplementation(async () => ({ ...stored })),
        updateOne,
        findOneAndUpdate: jest.fn(),
      };
      const confirmPayment = jest.fn().mockResolvedValue({ confirmed: true });
      const service = new PaymentsService(
        paymentModel as unknown as Model<Payment>, {} as Model<PolicyAcceptance>, config,
        { createNotification: notify } as unknown as NotificationsService, {} as BookingPaymentSource,
        { confirmPayment } as unknown as FlightBookingsService,
      );
      const retrieve = jest.fn().mockResolvedValue({ id: 'pi_poll', amount_received: 12345, currency: 'usd', latest_charge: 'ch_1', metadata: { bookingId, bookingType: 'FLIGHT', userId }, ...intent });
      Object.assign(service, { stripe: { paymentIntents: { retrieve } } });
      return { service, paymentModel, confirmPayment, retrieve };
    }

    it('records a payment Stripe reports as succeeded and confirms the flight booking', async () => {
      const { service, confirmPayment, retrieve } = setup({ status: 'succeeded' });
      await expect(service.getPayment(new Types.ObjectId().toString(), userId)).resolves.toMatchObject({ status: PaymentStatus.SUCCEEDED, transactionId: 'ch_1' });
      expect(retrieve).toHaveBeenCalledWith('pi_poll');
      expect(confirmPayment).toHaveBeenCalledWith(bookingId, expect.any(String));
    });

    it('does not fail a retried payment from a stale decline still on the intent', async () => {
      const { service, paymentModel } = setup({ status: 'requires_payment_method', last_payment_error: { message: 'Your card was declined.' } });
      await expect(service.getPayment(new Types.ObjectId().toString(), userId)).resolves.toMatchObject({ status: PaymentStatus.PENDING });
      expect(paymentModel.updateOne).not.toHaveBeenCalled();
      expect(paymentModel.findOneAndUpdate).not.toHaveBeenCalled();
    });
  });

  it.each(['error', 'pending', 'failed', 'stale'])('does not claim refund success for provider result/job %s', async (status) => {
    const payment = { id: 'payment', amount: 100, currency: 'USD', userId: new Types.ObjectId(userId), stripePaymentIntentId: 'pi_test', status: PaymentStatus.SUCCEEDED, save: jest.fn() };
    const findOne = jest.fn().mockResolvedValue(payment);
    const refund = { _id: new Types.ObjectId(), id: new Types.ObjectId().toString(), amount: 100, status: 'PENDING', createdAt: status === 'stale' ? new Date(0) : new Date() };
    const updateOne = jest.fn().mockImplementation(async (_filter, update: { $set: object }) => { Object.assign(refund, update.$set); });
    const refundModel = { findOne: jest.fn().mockResolvedValue(refund), updateOne, findById: jest.fn().mockResolvedValue(refund) };
    const service = new RefundsService(
      { findOne } as unknown as Model<Payment>, refundModel as unknown as Model<Refund>,
      config, { createNotification: notify } as unknown as NotificationsService,
      { quote: jest.fn().mockResolvedValue({ totalCents: 10000, amountCents: 10000, currency: 'USD', reason: 'USER_CANCELLATION' }), recordStatus: jest.fn() } as unknown as RefundBookingSource,
    );
    const create = status === 'error' ? jest.fn().mockRejectedValue(new Error('offline')) : jest.fn().mockResolvedValue({ id: 're_provider', status });
    Object.assign(service, { stripe: { refunds: { create } } });
    const result = service.processRefund(userId, { bookingId, bookingType: BookingType.FLIGHT, reason: 'USER_CANCELLATION', daysBefore: 10 }, [{ daysBefore: 0, refundPercentage: 100 }]);
    if (status === 'error' || status === 'stale') await expect(result).rejects.toThrow('Refund provider has not confirmed');
    else await expect(result).resolves.toMatchObject({ status: status.toUpperCase() });
    expect(findOne).toHaveBeenCalledWith(expect.objectContaining({ userId: new Types.ObjectId(userId) }));
    expect(refund.status).not.toBe('SUCCEEDED');
    expect(payment.save).not.toHaveBeenCalled();
    expect(payment.status).toBe(PaymentStatus.SUCCEEDED);
    if (status === 'stale') {
      expect(create).not.toHaveBeenCalled();
      expect(refund).toMatchObject({ errorMessage: 'MANUAL_PROVIDER_RECONCILIATION_REQUIRED' });
    }
  });
});
