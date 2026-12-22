import { ACCOUNT_TYPES, isIngestTransaction, PAYMENT_TYPES } from '@bt/shared/types';
import {
  type EditMergeSide,
  type EditMergeSkipReason,
  planEditMerge,
} from '@services/bank-data-providers/enablebanking/utils/plan-edit-merge';
import { syncGeneratedNote } from '@services/bank-data-providers/enablebanking/utils/transaction-metadata';
import { ingestMarkersOf } from '@services/ingest/ingest-markers';

type EditMergeValuesToMove = Extract<ReturnType<typeof planEditMerge>, { action: 'merge' }>['valuesToMove'];

/** A reconcilable row as far as the edit-merge policy reads it. */
export interface EditMergeRow extends EditMergeSide {
  accountType: ACCOUNT_TYPES;
  externalData: Record<string, unknown> | null;
}

type ReconciliationEditMergePlan =
  | { action: 'merge'; valuesToMove: EditMergeValuesToMove }
  | { action: 'skip'; reason: EditMergeSkipReason };

interface MachineBaseline {
  /** The note the pipeline that wrote the row put there, so an unchanged note is not an edit. */
  note: string | null;
  /** Left out for a row bank sync wrote: the account's default type or `bankTransfer`. */
  paymentType?: PAYMENT_TYPES;
  /** The unstamped category the pipeline picked, when the row is one a pipeline wrote. */
  categoryId?: string;
}

/**
 * What the pipeline that wrote a row put in its user-editable fields. An ingest row (tap, Wallet or
 * bank notification) wrote `ingest.systemNote`, the `mobilePayment` type and, when no rule or AI
 * stamped it, a category recorded as `ingest.systemCategoryId`. A row logged before those fields
 * existed carries only the `cardPayment` marker: its note was the merchant, and an unstamped
 * category was the pipeline's own pick. Any other row is read as a bank row: its sync note comes
 * from the raw payload (none for a manual or imported row) and the payment type is the account's
 * default or `bankTransfer`.
 */
const machineBaselineOf = ({ row }: { row: EditMergeRow }): MachineBaseline => {
  if (!isIngestTransaction({ externalData: row.externalData })) {
    return { note: syncGeneratedNote({ tx: row }) };
  }

  const ingest = ingestMarkersOf({ externalData: row.externalData });
  const cardPayment = row.externalData?.cardPayment as { merchant?: unknown } | undefined;
  const systemNote = typeof ingest.systemNote === 'string' ? ingest.systemNote : null;
  const merchant = typeof cardPayment?.merchant === 'string' ? cardPayment.merchant : null;
  const systemCategoryId = typeof ingest.systemCategoryId === 'string' ? ingest.systemCategoryId : undefined;

  return {
    note: systemNote ?? merchant,
    paymentType: PAYMENT_TYPES.mobilePayment,
    categoryId: systemCategoryId ?? (row.categorizationMeta ? undefined : row.categoryId),
  };
};

/**
 * Whether the row came from a bank feed that stores no raw payload to rebuild its note from (every
 * provider but Enable Banking), so an edited note cannot be told from the bank's own text.
 */
const hasUnknownBankNote = ({ row }: { row: EditMergeRow }): boolean =>
  row.accountType !== ACCOUNT_TYPES.system &&
  !isIngestTransaction({ externalData: row.externalData }) &&
  syncGeneratedNote({ tx: row }) === null;

/**
 * Decides which of the removed row's edits move onto the survivor of a reconciliation merge. It
 * wraps `planEditMerge` with each side's machine baseline, so only a real user edit can conflict:
 * two ingest rows with different spellings, history categories or machine notes merge, and the
 * survivor keeps its own values.
 *
 * With an unknown bank note on either side the survivor keeps its note and nothing conflicts: the
 * removed row stays restorable with its own note, while a note overwritten on the survivor would be lost.
 */
export const planReconciliationEditMerge = ({
  removed,
  survivor,
  defaultCategoryId,
  defaultPaymentType,
  now,
}: {
  removed: EditMergeRow;
  survivor: EditMergeRow;
  defaultCategoryId: string;
  /** The account's own default, which sync and manual entry write when no type is given. */
  defaultPaymentType: PAYMENT_TYPES | null;
  now: Date;
}): ReconciliationEditMergePlan => {
  const orphanBaseline = machineBaselineOf({ row: removed });
  const canonicalBaseline = machineBaselineOf({ row: survivor });
  const keepsSurvivorNote = [removed, survivor].some((row) => hasUnknownBankNote({ row }));

  return planEditMerge({
    orphan: removed,
    canonical: survivor,
    orphanSyncNote: keepsSurvivorNote ? removed.note : orphanBaseline.note,
    canonicalSyncNote: canonicalBaseline.note,
    orphanMachinePaymentType: orphanBaseline.paymentType,
    canonicalMachinePaymentType: canonicalBaseline.paymentType,
    orphanMachineCategoryId: orphanBaseline.categoryId,
    canonicalMachineCategoryId: canonicalBaseline.categoryId,
    defaultCategoryId,
    defaultPaymentType,
    now,
  });
};
