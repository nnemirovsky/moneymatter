import { describe, expect, it, jest } from '@jest/globals';

// The import chains of the services behind the catalog's tools open Redis connections.
jest.mock('@services/categories.service', () => ({ getCategories: jest.fn() }));
jest.mock('@services/accounts.service', () => ({ getAccounts: jest.fn() }));

import { toChatProposalCard } from './to-chat-proposal-card';

const ID = '3f1b9c2e-8d4a-4b6e-9c1d-2a7e5f0b8c11';

const row = (overrides: Record<string, unknown> = {}) =>
  ({
    id: '9a7c5e31-2b84-4d0f-8e66-1c3a5b7d9f20',
    status: 'pending',
    statusReason: null,
    revision: 1,
    toolName: 'update_account',
    cardKind: 'update',
    entity: 'account',
    danger: 'none',
    confirmation: 'none',
    confirmationPhrase: null,
    args: { accountId: ID, name: 'Wallet', excludeFromStats: false },
    editedFields: [],
    preview: { before: { id: ID, name: 'Cash', excludeFromStats: false, currentBalance: 10 } },
    uncertainFields: null,
    sources: [],
    dependsOn: [],
    executedArgs: null,
    result: null,
    error: null,
    createdAt: new Date('2026-10-18T09:00:00.000Z'),
    expiresAt: new Date('2026-10-19T09:00:00.000Z'),
    appliedAt: null,
    ...overrides,
  }) as never;

const createTransactionRow = (overrides: Record<string, unknown> = {}) =>
  row({
    toolName: 'create_transaction',
    cardKind: 'create',
    entity: 'transaction',
    args: {
      accountId: ID,
      payeeId: ID,
      categoryId: ID,
      amount: 12,
      time: '2026-10-19T07:26:00Z',
      transactionType: 'expense',
      transferNature: 'not_transfer',
      paymentType: 'cash',
      note: 'Nord Coffee',
    },
    preview: null,
    ...overrides,
  });

describe('toChatProposalCard', () => {
  describe('the currency of an amount the arguments do not state', () => {
    const fieldOf = ({ overrides, path }: { overrides: Record<string, unknown>; path: string }) =>
      toChatProposalCard({ row: row(overrides), parents: [] }).fields.find((field) => field.path === path);

    it('shows the balance of a loan in the currency of its account', () => {
      const field = fieldOf({
        path: 'currentBalance',
        overrides: {
          toolName: 'update_loan',
          entity: 'loan',
          args: { loanId: ID, currentBalance: 900 },
          preview: { before: { accountId: ID, moneyCurrencies: { currentBalance: 'EUR' } } },
        },
      });

      expect(field?.display).toEqual({ kind: 'money', currencyCode: 'EUR' });
    });

    it.each([
      ['pay_recurring_payment_period', 'action', 'amount', { subscriptionId: ID, periodId: ID, amount: 9 }],
      ['update_transaction_template', 'update', 'amount', { templateId: ID, amount: 9 }],
      ['update_transaction', 'update', 'destinationAmount', { id: ID, destinationAmount: 9 }],
      ['create_transaction', 'create', 'destinationAmount', { destinationTransactionId: ID, destinationAmount: 9 }],
      ['update_tracker', 'update', 'limitAmount', { trackerId: ID, limitAmount: 9 }],
      ['update_tracker_line', 'update', 'limitAmount', { trackerId: ID, lineId: ID, limitAmount: 9 }],
      ['create_tracker_line', 'create', 'limitAmount', { trackerId: ID, name: 'Food', limitAmount: 9 }],
    ])('shows %s in the stored currency', (toolName, cardKind, path, args) => {
      const field = fieldOf({
        path,
        overrides: { toolName, cardKind, args, preview: { before: { moneyCurrencies: { [path]: 'JPY' } } } },
      });

      expect(field?.display).toEqual({ kind: 'money', currencyCode: 'JPY' });
    });

    it.each([
      ['an account the amount moves to', 'update_transaction_template', 'amount', { templateId: ID, accountId: ID }],
      [
        'an account the payment books on',
        'pay_recurring_payment_period',
        'amount',
        { subscriptionId: ID, accountId: ID },
      ],
      ['a destination account', 'update_transaction', 'destinationAmount', { id: ID, destinationAccountId: ID }],
    ])('leaves the amount to %s', (_name, toolName, path, args) => {
      const field = fieldOf({
        path,
        overrides: {
          toolName,
          args: { ...args, [path]: 9 },
          preview: { before: { moneyCurrencies: { [path]: 'JPY' } } },
        },
      });

      expect(field?.display).toEqual({ kind: 'money' });
    });

    it('keeps the stored currency when the account argument is cleared', () => {
      const field = fieldOf({
        path: 'amount',
        overrides: {
          toolName: 'update_transaction_template',
          args: { templateId: ID, amount: 9, accountId: null },
          preview: { before: { moneyCurrencies: { amount: 'JPY' } } },
        },
      });

      expect(field?.display).toEqual({ kind: 'money', currencyCode: 'JPY' });
    });

    it('reads the bookkeeping that carries the currency as no value of the card', () => {
      const card = toChatProposalCard({
        row: row({
          toolName: 'update_transaction_template',
          args: { templateId: ID, amount: 9 },
          preview: { before: { amount: 5, moneyCurrencies: { amount: 'JPY' } } },
        }),
        parents: [],
      });

      expect(card.target?.find((field) => field.path === 'amount')?.display).toEqual({
        kind: 'money',
        currencyCode: 'JPY',
      });
      expect(card.target?.some((field) => field.path === 'moneyCurrencies')).toBe(false);
      expect(card.fields.some((field) => field.path === 'moneyCurrencies')).toBe(false);
    });
  });

  it('offers only the alternatives that could replace the value of the field', () => {
    const card = toChatProposalCard({
      row: row({
        toolName: 'update_recurring_payment',
        entity: 'subscription',
        args: { id: ID, expectedAmount: 2.59, note: 'Gas' },
        preview: null,
        uncertainFields: [
          {
            field: 'expectedAmount',
            reason: 'guessedFromAttachment',
            alternatives: [3.1, 'The real amount may differ from this estimate'],
          },
          { field: 'note', reason: 'other', alternatives: ['Gas bill'] },
        ],
      }),
      parents: [],
    });

    const uncertainOf = ({ path }: { path: string }) => card.fields.find((field) => field.path === path)?.uncertain;

    expect(uncertainOf({ path: 'expectedAmount' })).toEqual({ reason: 'guessedFromAttachment', alternatives: [3.1] });
    expect(uncertainOf({ path: 'note' })).toEqual({ reason: 'other', alternatives: ['Gas bill'] });
  });

  it('names the record a delete or update card targets from its preview, and no record for a create card', () => {
    const before = { id: ID, amount: 28.1, currencyCode: 'GEL', note: 'Nord Coffee', time: '2026-10-19T07:26:00.000Z' };
    const base = { toolName: 'delete_transaction', cardKind: 'delete', entity: 'transaction', args: { id: ID } };

    const del = toChatProposalCard({ row: row({ ...base, preview: { before } }), parents: [] });
    const update = toChatProposalCard({ row: row({ ...base, cardKind: 'update', preview: { before } }), parents: [] });
    const create = toChatProposalCard({ row: createTransactionRow({ preview: { before } }), parents: [] });
    const unresolved = toChatProposalCard({ row: row({ ...base, preview: null }), parents: [] });

    expect(del.target?.map((field) => field.path)).toEqual(['amount', 'time', 'note']);
    expect(update.target?.map((field) => field.path)).toEqual(['amount', 'time', 'note']);
    expect(create).not.toHaveProperty('target');
    expect(unresolved).not.toHaveProperty('target');
  });

  it('shows the ids of a transaction as records, its time as a date and time and its enums as choices', () => {
    const card = toChatProposalCard({ row: createTransactionRow(), parents: [] });
    const display = (path: string) => card.fields.find((field) => field.path === path)?.display?.kind;

    expect(['accountId', 'payeeId', 'categoryId'].map(display)).toEqual(['entity', 'entity', 'entity']);
    expect(display('time')).toBe('datetime');
    expect(['transactionType', 'transferNature', 'paymentType'].map(display)).toEqual(['enum', 'enum', 'enum']);
    expect(display('amount')).toBe('money');
  });

  it('shows the value before on each field the call changes', () => {
    const card = toChatProposalCard({ row: row(), parents: [] });

    expect(card.fields.find((field) => field.path === 'name')).toMatchObject({ value: 'Wallet', before: 'Cash' });
  });

  it('marks the argument that names the target record, and no other', () => {
    const card = toChatProposalCard({ row: row(), parents: [] });

    expect(card.fields.find((field) => field.path === 'accountId')?.namesRecord).toBe(true);
    expect(card.fields.find((field) => field.path === 'name')).not.toHaveProperty('namesRecord');
  });

  it('sends the related counts that are not zero', () => {
    const card = toChatProposalCard({
      row: row({ preview: { before: null, counts: { splitCount: 2, transferTwinCount: 1, refundLinkCount: 0 } } }),
      parents: [],
    });

    expect(card.counts).toEqual({ splitCount: 2, transferTwinCount: 1 });
  });

  it('sends no counts when the preview holds none, or only zeros', () => {
    expect(toChatProposalCard({ row: row(), parents: [] })).not.toHaveProperty('counts');
    expect(
      toChatProposalCard({ row: row({ preview: { before: null, counts: { splitCount: 0 } } }), parents: [] }),
    ).not.toHaveProperty('counts');
  });

  it('leaves out the value before on a field the call leaves as it is, and on one the row does not hold', () => {
    const card = toChatProposalCard({ row: row(), parents: [] });

    expect(card.fields.find((field) => field.path === 'excludeFromStats')).not.toHaveProperty('before');
    expect(card.fields.find((field) => field.path === 'accountId')).not.toHaveProperty('before');
  });

  it('shows no value before when the preview holds no row', () => {
    const card = toChatProposalCard({ row: row({ preview: { before: null } }), parents: [] });

    expect(card.fields.every((field) => !('before' in field))).toBe(true);
  });

  it('compares objects by value, so an unchanged nested argument shows no value before', () => {
    const card = toChatProposalCard({
      row: row({
        toolName: 'update_transaction_automation',
        entity: 'transactionAutomation',
        args: { id: ID, conditions: { match: 'all', items: [] } },
        preview: { before: { id: ID, conditions: { match: 'all', items: [] } } },
      }),
      parents: [],
    });

    expect(card.fields.find((field) => field.path === 'conditions')).not.toHaveProperty('before');
  });

  describe('statusReason', () => {
    it('sends the reason a closed card ended with, so the card can say it was settled elsewhere', () => {
      const card = toChatProposalCard({
        row: row({ status: 'rejected', statusReason: 'resolvedElsewhere' }),
        parents: [],
      });

      expect(card.statusReason).toBe('resolvedElsewhere');
    });

    it('sends none for a card without a reason', () => {
      expect(toChatProposalCard({ row: row(), parents: [] })).not.toHaveProperty('statusReason');
    });

    it('leaves the reason of a stale card to its stale block', () => {
      const card = toChatProposalCard({
        row: row({ status: 'stale', statusReason: 'chat.cards.stale.targetChanged' }),
        parents: [],
      });

      expect(card).not.toHaveProperty('statusReason');
      expect(card.stale?.reasonKey).toBe('chat.cards.stale.targetChanged');
    });
  });
  it('marks the argument that names the target record, and no other', () => {
    const card = toChatProposalCard({ row: row(), parents: [] });

    expect(card.fields.find((field) => field.path === 'accountId')?.namesRecord).toBe(true);
    expect(card.fields.find((field) => field.path === 'name')).not.toHaveProperty('namesRecord');
  });

  describe('the title of an update to a transaction', () => {
    const updateRow = (overrides: Record<string, unknown> = {}) =>
      row({
        toolName: 'update_transaction',
        cardKind: 'update',
        entity: 'transaction',
        args: { transactionId: ID, note: 'Lunch' },
        ...overrides,
      });

    it('says update for a transaction the owner kept', () => {
      const card = toChatProposalCard({ row: updateRow(), parents: [] });

      expect(card.title).toEqual({ key: 'chat.cards.title.update', params: { entity: 'transaction' } });
    });

    it('says add details for a transaction the automation wrote and the owner has not confirmed', () => {
      const card = toChatProposalCard({
        row: updateRow({ preview: { before: { id: ID, note: '' }, automationCreated: true } }),
        parents: [],
      });

      expect(card.title).toEqual({ key: 'chat.cards.title.addDetails', params: { entity: 'transaction' } });
    });

    it('titles a stored confirm card "add details" without the preview marker, and leaves out its record id', () => {
      const card = toChatProposalCard({
        row: updateRow({ toolName: 'confirm_ingest_payment', args: { transactionId: ID, note: 'Domain' } }),
        parents: [],
      });

      expect(card.title.key).toBe('chat.cards.title.addDetails');
      expect(card.fields.find((field) => field.path === 'transactionId')?.namesRecord).toBe(true);
      expect(card.fields.find((field) => field.path === 'note')).not.toHaveProperty('namesRecord');
    });

    it('leaves out the source id of a notification source card, which already shows the source by name', () => {
      const card = toChatProposalCard({
        row: row({
          toolName: 'set_notification_source',
          cardKind: 'update',
          entity: 'notificationSource',
          args: { sourceId: ID, mode: 'approved' },
        }),
        parents: [],
      });

      expect(card.fields.find((field) => field.path === 'sourceId')?.namesRecord).toBe(true);
      expect(card.fields.find((field) => field.path === 'mode')).not.toHaveProperty('namesRecord');
    });

    it('keeps the update title for other kinds of card and other entities', () => {
      const account = toChatProposalCard({
        row: row({ preview: { before: { id: ID }, automationCreated: true } }),
        parents: [],
      });
      const remove = toChatProposalCard({
        row: updateRow({ cardKind: 'delete', preview: { before: { id: ID }, automationCreated: true } }),
        parents: [],
      });

      expect(account.title.key).toBe('chat.cards.title.update');
      expect(remove.title.key).toBe('chat.cards.title.delete');
    });
  });

  describe('a parked payment waiting for its account', () => {
    const ingestRow = ({
      args = {},
      reason = 'unknownAccount',
      before = {},
    }: {
      args?: Record<string, unknown>;
      reason?: string;
      before?: Record<string, unknown>;
    }) =>
      row({
        toolName: 'log_ingest_request',
        cardKind: 'action',
        entity: 'ingestRequest',
        args: { requestId: ID, ...args },
        preview: { before: { reason, requestId: ID, ...before } },
      });

    it('is not applicable, so not safe for approve-all, until an account is chosen', () => {
      const card = toChatProposalCard({ row: ingestRow({}), parents: [] });

      expect(card.canApply).toEqual({ ok: false, reasonKey: 'chat.cards.ingestAccountRequired' });
      expect(card.safe).toBe(false);
    });

    it('is safe once the owner has chosen the account', () => {
      const card = toChatProposalCard({ row: ingestRow({ args: { accountId: ID } }), parents: [] });

      expect(card.canApply).toEqual({ ok: true });
      expect(card.safe).toBe(true);
    });

    it('can be approved on its own without an account when parked for another reason, but is not safe for approve-all', () => {
      const card = toChatProposalCard({ row: ingestRow({ reason: 'lowConfidence' }), parents: [] });

      expect(card.canApply).toEqual({ ok: true });
      expect(card.safe).toBe(false);
    });

    it('is safe for approve-all once an account is chosen, whatever it was parked for', () => {
      const card = toChatProposalCard({
        row: ingestRow({ reason: 'lowConfidence', args: { accountId: ID } }),
        parents: [],
      });

      expect(card.safe).toBe(true);
    });

    describe('an own transfer', () => {
      const OTHER = 'b3f1c2d9-7a54-4b18-9c0e-5d2a8b6f4e11';

      it('needs its own side once the other side is chosen', () => {
        const card = toChatProposalCard({
          row: ingestRow({ reason: 'ownTransfer', args: { counterAccountId: OTHER } }),
          parents: [],
        });

        expect(card.canApply).toEqual({ ok: false, reasonKey: 'chat.cards.ingestAccountRequired' });
        expect(card.fields.map((field) => field.path)).toContain('accountId');
      });

      it('can be approved with both sides, and shows the other side, but is never safe for approve-all', () => {
        const card = toChatProposalCard({
          row: ingestRow({
            reason: 'ownTransfer',
            args: { accountId: ID, counterAccountId: OTHER },
            before: { counter: { accountId: OTHER, currencyCode: 'USD', amount: 699.89 } },
          }),
          parents: [],
        });

        expect(card.canApply).toEqual({ ok: true });
        expect(card.ingestRequest?.counter).toEqual({ accountId: OTHER, currencyCode: 'USD', amount: 699.89 });
        expect(card.safe).toBe(false);
      });

      it('can be approved without either side, as before', () => {
        const card = toChatProposalCard({ row: ingestRow({ reason: 'ownTransfer' }), parents: [] });

        expect(card.canApply).toEqual({ ok: true });
        expect(card.safe).toBe(false);
      });

      it('offers no payee or category once logged as a transfer', () => {
        const card = toChatProposalCard({
          row: ingestRow({ reason: 'ownTransfer', args: { accountId: ID, counterAccountId: OTHER } }),
          parents: [],
        });

        expect(card.fields.map((field) => field.path)).not.toContain('payeeId');
        expect(card.fields.map((field) => field.path)).not.toContain('categoryId');
        expect(card.ingestRequest).not.toHaveProperty('payee');
        expect(card.ingestRequest).not.toHaveProperty('category');
      });
    });

    describe('the payee and category of a plain payment', () => {
      const PAYEE = 'c4d2e3f0-8b65-4c29-8d1f-6e3b9c7a5f22';
      const CATEGORY = 'd5e3f4a1-9c76-4d3a-9e2f-7f4cad8b6a33';

      it('shows what approving gives the payment, with both fields there to choose', () => {
        const card = toChatProposalCard({
          row: ingestRow({
            args: { accountId: ID },
            before: {
              payee: { id: null, name: 'ANTHROPIC* CLAUDE SUB' },
              category: { id: CATEGORY, source: 'default' },
            },
          }),
          parents: [],
        });

        expect(card.ingestRequest?.payee).toEqual({ id: null, name: 'ANTHROPIC* CLAUDE SUB' });
        expect(card.ingestRequest?.category).toEqual({ id: CATEGORY, source: 'default' });

        const payee = card.fields.find((field) => field.path === 'payeeId')!;
        const category = card.fields.find((field) => field.path === 'categoryId')!;
        expect(payee).toMatchObject({ labelKey: 'chat.fields.payeeId', editable: { type: 'entity', entity: 'payee' } });
        expect(payee.value).toBeUndefined();
        expect(category).toMatchObject({
          labelKey: 'chat.fields.categoryId',
          editable: { type: 'entity', entity: 'category' },
        });
      });

      it('keeps the payee and category the owner chose', () => {
        const card = toChatProposalCard({
          row: ingestRow({
            args: { accountId: ID, payeeId: PAYEE, categoryId: CATEGORY },
            before: { payee: { id: PAYEE, name: 'Claude' }, category: { id: CATEGORY, source: 'history' } },
          }),
          parents: [],
        });

        expect(card.fields.find((field) => field.path === 'payeeId')?.value).toBe(PAYEE);
        expect(card.fields.find((field) => field.path === 'categoryId')?.value).toBe(CATEGORY);
        expect(card.ingestRequest?.payee).toEqual({ id: PAYEE, name: 'Claude' });
      });

      it('says a payment that resolves to no payee gets none', () => {
        const card = toChatProposalCard({
          row: ingestRow({ before: { payee: null, category: { id: CATEGORY, source: 'default' } } }),
          parents: [],
        });

        expect(card.ingestRequest?.payee).toBeNull();
      });
    });
  });
});
