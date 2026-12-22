import { ACCOUNT_TYPES, type TransactionLocation } from '@bt/shared/types';
import { Money } from '@common/types/money';
import { getAccountOwnerUserId } from '@models/accounts.model';
import Transactions from '@models/transactions.model';
import { getUserDefaultCategory } from '@models/users.model';
import { queueCategorizationAfterCommit } from '@services/ai-categorization';
import { calculateRefAmount } from '@services/calculate-ref-amount.service';
import { normalizePayeeName } from '@services/payees/normalize-name';
import { ensureAliasExists, isPayeeNameIgnored, resolveNormalizedName } from '@services/payees/payee-namespace';
import { resolvePayeeForIncomingRow } from '@services/payees/resolve-payee-for-incoming-row';

import { deriveStoredZone } from '../recorded-zone';
import { hasMerchantAffinity } from './card-payment-tolerance';
import { loadPlanNames } from './find-planned-match';

export interface IncomingTransactionData {
  time: Date;
  timeZone?: string | null;
  utcOffsetMinutes?: number | null;
  note?: string | null;
  originalId?: string | null;
  externalData?: Record<string, unknown> | null;
  commissionRate?: Money;
  cashbackAmount?: Money;
  originalAmount?: Money | null;
  originalCurrencyCode?: string | null;
  accountType: ACCOUNT_TYPES;
  rawMerchantName?: string | null;
  externalUrl?: string | null;
  externalReference?: string | null;
  location?: TransactionLocation | null;
}

export const joinNotes = ({
  plannedNote,
  bankNote,
}: {
  plannedNote?: string | null;
  bankNote?: string | null;
}): string | null => {
  const parts = [plannedNote, bankNote].map((part) => part?.trim()).filter((part): part is string => Boolean(part));

  return parts.length > 0 ? parts.join(' | ') : null;
};

/** The row's ref amounts for `amount` and `commissionRate` dated `date`. */
export const refAmountsAt = async ({
  row,
  amount,
  commissionRate,
  date,
}: {
  row: Transactions;
  amount: Money;
  commissionRate: Money;
  date: Date;
}): Promise<{ refAmount: Money; refCommissionRate: Money }> => {
  if (row.refCurrencyCode === row.currencyCode) return { refAmount: amount, refCommissionRate: commissionRate };

  const definitionOwnerUserId = await getAccountOwnerUserId({ id: row.accountId });
  const convert = ({ money }: { money: Money }) =>
    calculateRefAmount({
      userId: row.userId,
      definitionOwnerUserId,
      amount: money,
      baseCode: row.currencyCode,
      quoteCode: row.refCurrencyCode,
      date,
    });

  return {
    // A transfer leg's ref can be its twin's amount, which a rate conversion would break.
    refAmount: row.transferId ? row.refAmount : await convert({ money: amount }),
    refCommissionRate: await convert({ money: commissionRate }),
  };
};

/**
 * The bank's wording of a merchant becomes an alias of the plan's payee, so the next payment
 * there is recognized by name. Only wording that is about the plan's merchant is learned: an
 * exact-amount booking from an unrelated shop also settles a plan, and its text must not become
 * an alias. Text the user ignores, and text that already names a payee, is left alone.
 */
const learnBankMerchantAlias = async ({
  planned,
  incoming,
}: {
  planned: Transactions;
  incoming: IncomingTransactionData;
}): Promise<void> => {
  const rawName = (incoming.rawMerchantName?.trim() || incoming.note?.trim()) ?? '';
  const normalizedName = normalizePayeeName({ raw: rawName });
  if (!planned.payeeId || !normalizedName) return;

  const planNames = (await loadPlanNames({ plans: [planned] })).get(planned.id) ?? [];
  if (!hasMerchantAffinity({ planNames, incomingText: rawName })) return;
  if (await isPayeeNameIgnored({ userId: planned.userId, normalizedName })) return;
  if (await resolveNormalizedName({ userId: planned.userId, normalized: normalizedName })) return;

  await ensureAliasExists({ payeeId: planned.payeeId, rawName, normalizedName });
};

/**
 * Write the bank's data into a locked row, in place, and stamp `marker` into its `externalData`.
 * The instance carries the row lock and firing its hooks is what applies the balance transition,
 * so the write must stay on this instance rather than going through any id-based helper.
 *
 * `amount` is the bank's figure when it differs from the row's; it is written together with the
 * transition so the balance moves by what the bank booked, and `refAmount` follows it.
 */
export const mergeIncomingIntoRow = async ({
  row,
  incoming,
  marker,
  amount = row.amount,
}: {
  row: Transactions;
  incoming: IncomingTransactionData;
  marker: Record<string, unknown>;
  amount?: Money;
}): Promise<Transactions> => {
  const commissionRate = incoming.commissionRate ?? Money.zero();
  const refs = await refAmountsAt({ row, amount, commissionRate, date: incoming.time });

  // A locked null payee is a deliberate "no payee" choice; the bank merchant must not override it.
  // Merged rows never reach the post-sync backfill listener, so this is their only chance at a link.
  const payeeId =
    row.payeeId ??
    (row.payeeLocked
      ? null
      : await resolvePayeeForIncomingRow({
          ownerUserId: row.userId,
          rawMerchantName: incoming.rawMerchantName,
          note: incoming.note,
          failureLogMessage: 'Failed to resolve Payee while merging an incoming transaction; leaving it unlinked',
          logContext: { transactionId: row.id, accountId: row.accountId },
        }));

  const originalSource = row.originalCurrencyCode ? row : incoming;

  // The incoming zone wins when it has one. Otherwise the row keeps its own zone, with the offset
  // recomputed at the new time; a row without a zone takes the offset the incoming row stated.
  const recordedZone = deriveStoredZone({
    time: incoming.time,
    timeZone: incoming.timeZone || row.timeZone,
    utcOffsetMinutes: incoming.utcOffsetMinutes,
  });

  await row.update({
    ...refs,
    amount,
    commissionRate,
    cashbackAmount: incoming.cashbackAmount ?? Money.zero(),
    time: incoming.time,
    timeZone: recordedZone.timeZone,
    utcOffsetMinutes: recordedZone.utcOffsetMinutes,
    originalId: incoming.originalId ?? null,
    accountType: incoming.accountType,
    note: joinNotes({ plannedNote: row.note, bankNote: incoming.note }),
    externalUrl: row.externalUrl ?? incoming.externalUrl ?? null,
    externalReference: row.externalReference ?? incoming.externalReference ?? null,
    location: row.location ?? incoming.location ?? null,
    originalAmount: originalSource.originalAmount ?? null,
    originalCurrencyCode: originalSource.originalCurrencyCode ?? null,
    externalData: { ...incoming.externalData, ...marker },
    payeeId,
    isPlanned: false,
  });

  return row;
};

/**
 * Confirms a locked planned row with the bank's data. `amount` is the bank's figure when it differs
 * from the plan's (a card-payment plan settling with a tip or at a converted price).
 *
 * A card-payment plan (`externalData.cardPayment`) keeps that marker and `applyAutomations`, learns
 * the bank's merchant wording as a payee alias, and, when nothing categorized it, goes to the AI
 * queue after commit, since a merged row never reaches the post-sync listeners.
 */
export const mergeIntoPlanned = async ({
  planned,
  incoming,
  amount,
}: {
  planned: Transactions;
  incoming: IncomingTransactionData;
  amount?: Money;
}): Promise<Transactions> => {
  const cardPayment = planned.externalData?.cardPayment;
  const merged = await mergeIncomingIntoRow({
    row: planned,
    incoming,
    amount,
    marker: {
      ...(cardPayment ? { cardPayment, applyAutomations: planned.externalData?.applyAutomations } : {}),
      plannedMerge: { mergedAt: new Date().toISOString() },
    },
  });

  if (cardPayment) {
    await learnBankMerchantAlias({ planned: merged, incoming });

    if (!merged.categorizationMeta && merged.categoryId === (await getUserDefaultCategory({ id: merged.userId }))) {
      await queueCategorizationAfterCommit({ userId: merged.userId, transactionIds: [merged.id] });
    }
  }

  return merged;
};
