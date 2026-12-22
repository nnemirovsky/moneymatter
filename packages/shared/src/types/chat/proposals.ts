import type { GoalDisplayStatus } from '../goals';
import type { NotificationSourceDisplay } from '../ingest/ingest-event';
import type { ChatEntityKind, ChatEntityRef } from './fields';
import type { ChatPageContext } from './messages';
import type { ChatTableColumn, ChatTableRow } from './visuals';

export type ChatProposalStatus =
  | 'pending'
  | 'applying'
  | 'applied'
  | 'rejected'
  | 'failed'
  | 'stale'
  | 'blocked'
  | 'superseded'
  | 'expired'
  | 'unknown';

export const CHAT_CARD_KINDS = ['create', 'update', 'delete', 'bulk', 'merge', 'link', 'settings', 'action'] as const;

export type ChatCardKind = (typeof CHAT_CARD_KINDS)[number];

/** The i18n key of a card's title; the entity name goes in as the `entity` param. */
export const chatCardTitleKey = ({ kind }: { kind: ChatCardKind }): string => `chat.cards.title.${kind}`;

/**
 * The title of an update card that completes a transaction the automation just wrote (a payment it ingested,
 * still waiting for the owner): the card fills in details rather than editing something the owner kept.
 */
export const CHAT_CARD_ADD_DETAILS_TITLE_KEY = 'chat.cards.title.addDetails';

export type ChatCardDanger = 'none' | 'destructive' | 'highImpact';

export type ChatConfirmationMode = 'none' | 'confirm' | 'typed';

/** Why the model is unsure about a field; the only way a card can express doubt, so it is never prose. */
export const CHAT_UNCERTAINTY_REASONS = [
  'guessedFromHistory',
  'guessedFromAttachment',
  'ambiguousMatch',
  'missingInSource',
  'inferredDate',
  'convertedCurrency',
  'other',
] as const;

/**
 * Reasons only the server sets, from a check against the user's own data. The model cannot name one, so
 * a card never claims a check that did not happen.
 */
const CHAT_SERVER_UNCERTAINTY_REASONS = ['accountHistoryMismatch'] as const;

export type ChatUncertaintyReason =
  | (typeof CHAT_UNCERTAINTY_REASONS)[number]
  | (typeof CHAT_SERVER_UNCERTAINTY_REASONS)[number];

/**
 * A field of a card the user should check, shown highlighted: the model's own `_chat.uncertain` entry, or the
 * server's mark from a check against the user's data (`accountHistoryMismatch`). Stored on the proposal.
 */
export interface ChatUncertainField {
  field: string;
  reason: ChatUncertaintyReason;
  alternatives?: unknown[];
}

/** Where a card's values came from; the "details" section lists them. */
export type ChatSource =
  | { type: 'toolCall'; callId: string; toolName: string; args: unknown }
  | { type: 'attachment'; attachmentId: string; fileName: string }
  | { type: 'pageContext'; context: ChatPageContext }
  | { type: 'analysis'; partId: string };

export interface ChatCardTitle {
  key: string;
  params: Record<string, string | number>;
}

export type ChatFieldDisplay = {
  kind: 'money' | 'date' | 'datetime' | 'entity' | 'enum' | 'text' | 'boolean' | 'matchingRules' | 'goalAccounts';
  currencyCode?: string;
  entity?: ChatEntityRef & { label: string };
};

export type ChatFieldEditable = {
  type: 'text' | 'number' | 'money' | 'date' | 'datetime' | 'enum' | 'boolean' | 'entity';
  entity?: ChatEntityKind;
  options?: string[];
};

export interface ChatCardField {
  /** Top-level argument name. */
  path: string;
  /** From `CHAT_FIELD_LABEL_KEYS`. */
  labelKey: string;
  /** The validated argument; a `$proposal:` ref is resolved to a parent link. */
  value: unknown;
  display?: ChatFieldDisplay;
  /** Update cards: the value before the change. */
  before?: unknown;
  /** The argument that only names the record an update or delete acts on (a policy's target field). */
  namesRecord?: true;
  editable: null | ChatFieldEditable;
  uncertain?: { reason: ChatUncertaintyReason; alternatives?: unknown[] };
}

/** Count plus up to 10 sample rows of what a bulk, merge or delete card affects. */
export interface ChatCardAffected {
  /** i18n key of the table title, with `count` as its param; the card says "Affects N" without one. */
  titleKey?: string;
  count: number;
  columns: ChatTableColumn[];
  rows: ChatTableRow[];
  truncated: boolean;
}

export interface ChatCardWarning {
  key: string;
  params?: Record<string, string | number>;
  /** The service would refuse the call for this reason, so the card cannot be approved as it stands. */
  blocksApproval?: boolean;
}

export interface ChatCardDependency {
  id: string;
  title: ChatCardTitle;
  status: ChatProposalStatus;
  revision: number;
}

export interface ChatCardError {
  messageKey?: string;
  message?: string;
}

/** Where a goal stands against its target, in the goal's own currency. Decimals. */
export interface ChatGoalProgress {
  currencyCode: string;
  targetAmount: number;
  /** What the linked accounts' shares are worth now; `null` while the goal currency has no rate. */
  currentValue: number | null;
  /** `currentValue` as a share of the target, 0 to 100; `null` without a value. */
  percent: number | null;
  status: GoalDisplayStatus;
}

/** A goal card shows the progress before the call and after it; either is `null` where there is none (a new goal has no before). */
export interface ChatGoalProgressChange {
  before: ChatGoalProgress | null;
  after: ChatGoalProgress | null;
}

/** What the server computed the call will do, stored on the proposal and shown on the card. */
export interface ChatProposalPreview {
  /**
   * The entity as it is now, for update and delete cards. Under `moneyCurrencies` it holds the currency of each money
   * argument a card can leave without one, by argument name; a card with no entity to read carries only that.
   */
  before?: Record<string, unknown> | null;
  affected?: ChatCardAffected;
  /** Related counts, such as the transactions an account holds. */
  counts?: Record<string, number>;
  /** The target is a transaction the automation wrote that the owner has not confirmed yet. */
  automationCreated?: boolean;
  /** What the resolver wants the user to see before approving, such as the transfer twin a delete also removes. */
  warnings?: ChatCardWarning[];
  /** A goal call: its progress now and after the call. */
  goalProgress?: ChatGoalProgressChange;
  /**
   * Display names by `chatEntityRefKey`, so the card names a record and not only its kind: of the records the card's
   * arguments point at, read from the user's own data, for kinds the app holds no list of (a subscription, a
   * transaction, a plan), and of the payees, categories and accounts in the rows of `affected`.
   */
  labels?: Record<string, string>;
}

/**
 * What the preview was computed against. An approval recomputes it and compares: a different target
 * set, `updatedAt`, base currency or parent status makes the card stale.
 */
export interface ChatProposalSnapshot {
  baseCurrencyCode: string;
  updatedAt?: string | null;
  /** The frozen target ids of a filter-based bulk delete. */
  targetIds?: string[];
  /** Hash of the target set, and how many targets it holds (the number a stale card shows). */
  targetHash?: string;
  targetCount?: number;
  parentStatuses?: Record<string, ChatProposalStatus>;
  /** Set when an approval found the card stale: what moved, so the card can show it after a reload. */
  staleDiff?: { before?: unknown; after?: unknown };
}

/** The slimmed handler output and the entities it created or touched. */
export interface ChatProposalResult {
  refs: ChatEntityRef[];
  output?: unknown;
  /** The pending parents the same approval applied first. */
  alsoApplied?: string[];
}

/** What the card of a parked notification payment shows of it, for the one card kind that is not a field list. */
export interface ChatIngestRequestSummary {
  /** The park reason: `unknownAccount` needs an account, the others need a yes. */
  reason: string | null;
  /** The payee or merchant, else the app. */
  counterparty: string | null;
  /** The app the notification came from. */
  sourceName: string | null;
  amount: number | null;
  currencyCode: string | null;
  direction: 'debit' | 'credit' | null;
  cardName: string | null;
  cardLastDigits: string | null;
  time: string | null;
  /** The line saying why the payment waits. */
  summary: string | null;
  /** What approving on an account would teach: a link for the card, or the source's default account. */
  willLearn: 'card' | 'sourceDefault' | null;
  /** How many other waiting payments the same choice logs too; each gets its own confirm card. */
  alsoWaiting: number;
  /** For a lone notice the owner logs as a transfer: the account the other side goes on and what it takes (`null` while the amount is missing). */
  counter?: { accountId: string; currencyCode: string; amount: number | null };
  /** Other sources that told of this same payment (Wallet and the bank); approving links their cards too. */
  alsoSeenIn: { sourceName: string | null; cardName: string | null; cardLastDigits: string | null }[];
  /**
   * Set when the payment is one side of a currency exchange the bank told in two notices: both sides, the rate the
   * bank gave and the accounts at that bank the server suggests (`null` when it cannot tell). Approving logs both
   * and links them as one transfer.
   */
  conversion: ChatIngestConversion | null;
  /**
   * For a plain payment: the payee approving logs it with, the one the owner chose or else the one the merchant resolves
   * to (`id: null` for a new payee approving creates under `name`); `null` when it gets none. Absent for a transfer.
   */
  payee?: { id: string | null; name: string } | null;
  /**
   * For a plain payment: the category approving logs it in when the owner chooses none, and where it comes from (the
   * payee's rule, the payee's past payments, or the default category, which the AI may still change). Absent for a transfer.
   */
  category?: { id: string; source: ChatIngestCategorySource };
}

export type ChatIngestCategorySource = 'payeeRule' | 'history' | 'default';

export interface ChatIngestConversion {
  fromAmount: number;
  fromCurrencyCode: string | null;
  toAmount: number;
  toCurrencyCode: string | null;
  /** Units of the incoming currency per unit of the outgoing one. */
  rate: number | null;
  /** The rate the owner got on their earlier exchanges between the same two accounts, when there are any. */
  usualRate: number | null;
  /**
   * The note approving gives the exchange when none is written on the card: the one a business sender's message gave
   * it, else the one the owner wrote on the latest of those exchanges.
   */
  suggestedNote: string | null;
  fromAccountId: string | null;
  toAccountId: string | null;
}

export interface ChatProposalCard {
  id: string;
  /**
   * The notification source a card of the Automation inbox is about (a parked payment's source, or the source an
   * update asks to approve), so the card shows it with its app icon. Read with the card, so a later icon shows.
   */
  source?: NotificationSourceDisplay;
  status: ChatProposalStatus;
  /** Sent back on approve, with the parents' revisions. */
  revision: number;
  toolName: string;
  kind: ChatCardKind;
  entity: ChatEntityKind;
  danger: ChatCardDanger;
  /** `phrase` is the affected count a `typed` confirmation asks for. */
  confirmation: { mode: ChatConfirmationMode; phrase?: string };
  title: ChatCardTitle;
  fields: ChatCardField[];
  /**
   * Update and delete cards: the record the call targets as it is now, by its identifying fields (amount,
   * date, payee, note, account, name), so the user sees which record changes and not only its kind.
   */
  target?: ChatCardField[];
  affected?: ChatCardAffected;
  /** Set on the card of a parked notification payment, which shows the payment instead of a field list. */
  ingestRequest?: ChatIngestRequestSummary;
  /** Related records that are not zero, by count name (`splitCount`, `transferTwinCount`, ...); the card lists them. */
  counts?: Record<string, number>;
  /** A goal card: its progress before and after the call. */
  goalProgress?: ChatGoalProgressChange;
  /** Display names of the records the arguments point at, by `chatEntityRefKey`; see `ChatProposalPreview.labels`. */
  labels?: Record<string, string>;
  dependsOn: ChatCardDependency[];
  /** Amber card: the full URL and host the server will contact; the confirm repeats the host. */
  egress?: { url: string; host: string };
  /** Eligible for "Approve all safe". */
  safe: boolean;
  warnings: ChatCardWarning[];
  sources: ChatSource[];
  canApply: { ok: true } | { ok: false; reasonKey: string };
  stale?: { reasonKey: string; before?: unknown; after?: unknown };
  /**
   * Why a closed card ended, when the reason changes what the card says: `resolvedElsewhere` is an
   * inbox card whose record was settled outside the card. Not set on a stale card (`stale` has its own).
   */
  statusReason?: string;
  result?: { refs: ChatEntityRef[]; executedArgs: unknown; appliedAt: string; alsoApplied?: string[] };
  error?: ChatCardError;
  editedByUser: boolean;
  createdAt: string;
  expiresAt: string;
}

/**
 * An unapproved assistant card expires this long after it was proposed, pinned threads included. The
 * cards MoneyMatter itself posts in the automation inbox are the exception: they live 30 days
 * (`inboxConfig.cardTtlDays`), because they wait for the owner, not for a chat reply.
 */
export const CHAT_PROPOSAL_LIFETIME_MS = 24 * 60 * 60 * 1000;
