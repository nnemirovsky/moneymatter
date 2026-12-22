import { timeInputSchema } from '@common/lib/time-zones/resolve-time-input';
import { resolveUserTimeInput } from '@common/lib/time-zones/resolve-user-time';
import { recordId } from '@common/lib/zod/custom-types';
import { markPeriodPaidBodySchema } from '@controllers/subscriptions/shared-schemas';
import { markPeriodPaid } from '@services/subscriptions/mark-period-paid';

import { defineTool } from '../define-tool';

const bodyShape = markPeriodPaidBodySchema.shape;

export const payRecurringPaymentPeriodTool = defineTool({
  name: 'pay_recurring_payment_period',
  toolset: 'subscriptions',
  access: 'write',
  description:
    'Mark a recurring payment period as paid and open the next one. Either link an existing transaction (transactionId) or book a new one (createTransaction: true, with optional amount, time and accountId); the two cannot be combined. With neither, the period is only marked paid and no transaction is attached. A booked transaction is owned by the period: revert_recurring_payment_period deletes it. Only upcoming or overdue periods can be paid. Check the amounts first with preview_recurring_payment. Returns the period.',
  input: {
    subscriptionId: recordId().describe('ID of the recurring payment'),
    periodId: recordId().describe('ID of the period to pay (from get_recurring_payment_periods)'),
    transactionId: bodyShape.transactionId.describe(
      'ID of an existing transaction to link as the payment (see preview_recurring_payment). Not together with createTransaction',
    ),
    createTransaction: bodyShape.createTransaction.describe(
      'true to book a new transaction for this payment. Not together with transactionId',
    ),
    amount: bodyShape.amount.describe(
      'Decimal amount of the created transaction, in the account’s currency. Default: the recurring payment’s expected amount. Only with createTransaction',
    ),
    time: timeInputSchema()
      .optional()
      .describe(
        "When the payment happened: the user's local wall time without an offset (2026-10-21T16:00), never converted to UTC. Default: now. Only with createTransaction",
      ),
    timeZone: bodyShape.timeZone.describe(
      "IANA zone the wall time is read in and the created transaction records. Default: the user's own zone. Only with createTransaction",
    ),
    accountId: bodyShape.accountId.describe(
      'Account to book the created transaction on. It is also saved on the recurring payment, so give it for a recurring payment that has no account yet. Only with createTransaction',
    ),
    notes: bodyShape.notes.describe('Note to keep on the period'),
  },
  validate: ({ args }) => {
    // The either-or rule spans fields, so it runs on the REST body schema, not on the shape.
    // `time` stays out of it: `run` resolves the wall time in the user's zone.
    const { subscriptionId, periodId, time, ...rest } = args;
    return { subscriptionId, periodId, time, body: markPeriodPaidBodySchema.parse(rest) };
  },
  run: async ({ userId, args: { subscriptionId, periodId, time, body } }) => {
    // The time and zone only matter for the transaction this call books.
    const when = body.createTransaction
      ? await resolveUserTimeInput({ userId, mode: 'create', value: time, timeZone: body.timeZone })
      : undefined;

    return markPeriodPaid({
      userId,
      subscriptionId,
      periodId,
      transactionId: body.transactionId,
      notes: body.notes,
      createTransaction: body.createTransaction,
      amount: body.amount,
      time: when?.time,
      timeZone: when?.timeZone,
      utcOffsetMinutes: when?.utcOffsetMinutes,
      accountId: body.accountId,
    });
  },
});
