import { isIngestPlan, isLinkedTransfer, ACCOUNT_TYPES, RecordId, SUBSCRIPTION_LINK_STATUS } from '@bt/shared/types';
import { t } from '@i18n/index';
import { NotFoundError, ValidationError } from '@js/errors';
import Accounts from '@models/accounts.model';
import Balances from '@models/balances.model';
import RefundTransactions from '@models/refund-transactions.model';
import SubscriptionPeriods from '@models/subscription-periods.model';
import SubscriptionTransactions from '@models/subscription-transactions.model';
import TrackerTransactions from '@models/tracker-transactions.model';
import TransactionGroupItems from '@models/transaction-group-items.model';
import { dissolveUndersizedGroups } from '@models/transaction-groups.model';
import { findTransactions, updateTransactions } from '@models/transactions-query';
import { reconciliationRemovedWhere } from '@models/transactions-query/deletion-where';
import type Transactions from '@models/transactions.model';
import { updateAccountBalanceForChangedTx } from '@services/accounts/update-balance-for-changed-tx';
import { scheduleBalanceRevalue } from '@services/balances/revalue-balance-history.service';
import { assertNotInPayment, unlinkPaymentLegs } from '@services/transactions/payment-legs';
import { literal, Op } from 'sequelize';

export const rejectIfAny = ({ rows, key }: { rows: Transactions[]; key: string }) => {
  if (rows.length === 0) return;
  throw new ValidationError({ message: t({ key }), details: { transactionIds: rows.map((row) => row.id) } });
};

export const loadReconcilableRows = async ({
  userId,
  transactionIds,
}: {
  userId: number;
  transactionIds: RecordId[];
}): Promise<Transactions[]> => {
  // Row lock serializes concurrent merges of the same rows; the loser re-reads them as deleted and 404s.
  const rows = await findTransactions({
    where: { id: { [Op.in]: transactionIds } },
    planned: 'include',
    access: { creator: userId },
    balanceAdjustments: 'include',
    completeness: 'all',
    lock: true,
  });

  if (rows.length !== transactionIds.length) {
    throw new NotFoundError({ message: t({ key: 'transactions.notFound' }) });
  }

  rejectIfAny({
    // An adjustment corrects a balance instead of recording a payment, so it has no copy to reconcile.
    rows: rows.filter(
      (row) => row.accountType === ACCOUNT_TYPES.system && row.externalData?.balanceAdjustment === true,
    ),
    key: 'transactions.reconciliation.systemNotAllowed',
  });
  // A plan an ingest pipeline wrote is a copy of a payment the bank has yet to report; only the
  // owner's own plans are real intent that reconciliation must not touch.
  rejectIfAny({
    rows: rows.filter((row) => row.isPlanned && !isIngestPlan({ tx: row })),
    key: 'transactions.reconciliation.plannedNotAllowed',
  });
  rejectIfAny({
    rows: rows.filter((tx) => isLinkedTransfer({ tx })),
    key: 'transactions.reconciliation.transferNotAllowed',
  });
  // Link rows, not `refundLinked`: the flag is off while the counterpart sits in Trash.
  const refundLinks = await RefundTransactions.findAll({
    where: { [Op.or]: [{ originalTxId: { [Op.in]: transactionIds } }, { refundTxId: { [Op.in]: transactionIds } }] },
    attributes: ['originalTxId', 'refundTxId'],
  });
  const refundLinkedIds = new Set(refundLinks.flatMap((link) => [link.originalTxId, link.refundTxId]));
  rejectIfAny({
    rows: rows.filter((row) => refundLinkedIds.has(row.id)),
    key: 'transactions.reconciliation.refundNotAllowed',
  });

  return rows;
};

export const detachLinks = async ({ transactionIds }: { transactionIds: RecordId[] }) => {
  const where = { transactionId: { [Op.in]: transactionIds } };

  const groupItems = await TransactionGroupItems.findAll({ where, attributes: ['groupId'] });

  await Promise.all([
    TrackerTransactions.destroy({ where }),
    TransactionGroupItems.destroy({ where }),
    // `unlinked` markers stay so a restored row is not auto-matched back to a subscription the user unlinked.
    SubscriptionTransactions.destroy({ where: { ...where, status: SUBSCRIPTION_LINK_STATUS.active } }),
    SubscriptionPeriods.update({ transactionId: null, transactionAutoCreated: false }, { where }),
  ]);

  await dissolveUndersizedGroups({ groupIds: [...new Set(groupItems.map((item) => item.groupId))] });
};

/** The accounts of `rows` that no bank feeds: their balance is the sum of their rows. */
const findManualAccountIds = async ({ rows }: { rows: Pick<Transactions, 'accountId'>[] }): Promise<Set<RecordId>> => {
  const accounts = await Accounts.findAll({
    where: { id: { [Op.in]: [...new Set(rows.map((row) => row.accountId))] }, type: ACCOUNT_TYPES.system },
    attributes: ['id'],
  });
  return new Set(accounts.map((account) => account.id));
};

/** The rows whose amount is part of a manual account's balance; a hand-typed row on a bank account is not. */
const selectManualAccountRows = async ({ rows }: { rows: Transactions[] }): Promise<Transactions[]> => {
  const manualAccountIds = await findManualAccountIds({ rows });
  return rows.filter((row) => !row.isPlanned && manualAccountIds.has(row.accountId));
};

/**
 * Marks a hidden row whose amount left a manual balance. The account can be linked to a bank or
 * unlinked while the row is hidden, so on restore only this marker says whether the amount was ever
 * withdrawn: a row hidden on a bank account was not, and its amount is still in whatever balance the
 * account holds.
 */
const BALANCE_WITHDRAWN_PATH = '{reconciliation,balanceWithdrawn}';

/**
 * Hides rows from the books (soft delete) with the Transaction hooks off.
 *
 * - A row on a bank account moves no balance from the seam on, so hiding one moves none. The days
 *   before the seam are rebuilt by `scheduleRevalueOfAccounts`.
 * - A row of a manual (system) account is the ledger: its balance is the sum of its rows. Hiding one
 *   withdraws its amount exactly as `@BeforeDestroy` does (account balance and `Balances`) and marks
 *   the row, and `reapplyBalances` puts the amount back.
 * - A planned row (an ingest plan on a bank account) never moved a balance, so there is nothing to
 *   take back.
 *
 * A linked row leaves its payment first. Main rows holding other rows and the rows a payment
 * created are rejected: hiding one with hooks off would strand the rest of its payment.
 */
export const softDeleteTransactions = async ({
  userId,
  rows,
  mergedIntoId,
}: {
  userId: number;
  rows: Transactions[];
  mergedIntoId: RecordId | null;
}) => {
  const transactionIds = rows.map((row) => row.id);
  await unlinkPaymentLegs({ where: { id: { [Op.in]: transactionIds } } });
  await assertNotInPayment({ transactionIds });

  await updateTransactions({
    values: { deletedAt: new Date(), mergedIntoId, ...reconciliationRemovedWhere },
    where: { id: { [Op.in]: transactionIds } },
    planned: 'include',
    access: { creator: userId },
    balanceAdjustments: 'include',
  });

  const withdrawn = await selectManualAccountRows({ rows });
  if (!withdrawn.length) return;

  await updateTransactions({
    values: {
      externalData: literal(
        `COALESCE("externalData", '{}'::jsonb) || jsonb_build_object('reconciliation', COALESCE("externalData"->'reconciliation', '{}'::jsonb) || '{"balanceWithdrawn": true}'::jsonb)`,
      ),
    },
    where: { id: { [Op.in]: withdrawn.map((row) => row.id) } },
    paranoid: false,
    planned: 'include',
    access: { creator: userId },
    balanceAdjustments: 'include',
  });

  for (const row of withdrawn) {
    await updateAccountBalanceForChangedTx({
      accountId: row.accountId,
      prevAmount: row.amount,
      transactionType: row.transactionType,
      removedTransactionId: row.id,
    });
    await Balances.handleTransactionChange({ data: row, isDelete: true });
  }
};

/**
 * Puts back the amounts `softDeleteTransactions` withdrew, as `@AfterCreate` does, for the restored
 * rows that carry the marker and still sit on a manual account. A row whose account was linked to a
 * bank in the meantime stays out of the balance, which is now the bank's figure.
 */
export const reapplyBalances = async ({ userId, rows }: { userId: number; rows: Transactions[] }) => {
  const marked = rows.filter((row) =>
    Boolean(
      (row.externalData as { reconciliation?: { balanceWithdrawn?: unknown } } | null)?.reconciliation
        ?.balanceWithdrawn,
    ),
  );
  if (!marked.length) return;

  await updateTransactions({
    values: { externalData: literal(`"externalData" #- '${BALANCE_WITHDRAWN_PATH}'`) },
    where: { id: { [Op.in]: marked.map((row) => row.id) } },
    planned: 'include',
    access: { creator: userId },
    balanceAdjustments: 'include',
  });

  for (const row of await selectManualAccountRows({ rows: marked })) {
    await updateAccountBalanceForChangedTx({
      accountId: row.accountId,
      amount: row.amount,
      transactionType: row.transactionType,
    });
    await Balances.handleTransactionChange({ data: row });
  }
};

/** Reconciliation writes run with hooks off, so a seam account's history before the link day is rebuilt here. */
export const scheduleRevalueOfAccounts = async ({ rows }: { rows: Pick<Transactions, 'accountId'>[] }) => {
  for (const accountId of new Set(rows.map((row) => row.accountId))) {
    await scheduleBalanceRevalue({ accountId });
  }
};
