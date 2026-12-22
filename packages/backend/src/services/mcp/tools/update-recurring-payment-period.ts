import { recordId } from '@common/lib/zod/custom-types';
import { updatePeriodNotesBodySchema } from '@controllers/subscriptions/shared-schemas';
import { updatePeriodNotes } from '@services/subscriptions/update-period-notes';

import { defineTool } from '../define-tool';

export const updateRecurringPaymentPeriodTool = defineTool({
  name: 'update_recurring_payment_period',
  toolset: 'subscriptions',
  access: 'write',
  // PATCH /subscriptions/:id/periods/:periodId has no checkBaseCurrencyLock: a note carries no amount.
  lock: false,
  description:
    'Edit the note of a recurring payment period, in any status; notes is required and null clears the note. Nothing else about the period changes: use pay_recurring_payment_period, skip_recurring_payment_period or revert_recurring_payment_period for that (a revert keeps the note and can add the note of the open period it removes, so edit or clear a stale one with this tool). Returns the period.',
  input: {
    subscriptionId: recordId().describe('ID of the recurring payment'),
    periodId: recordId().describe('ID of the period, in any status'),
    notes: updatePeriodNotesBodySchema.shape.notes.describe(
      'New note for the period, up to 5000 characters. null (or a blank string) clears it.',
    ),
  },
  run: ({ userId, args }) => updatePeriodNotes({ userId, ...args }),
});
