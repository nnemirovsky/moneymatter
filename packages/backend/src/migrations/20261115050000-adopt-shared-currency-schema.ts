import { type QueryInterface, QueryTypes, type Transaction } from 'sequelize';

import { dropRealTransactionsViewSql } from './utils/real-transactions-view';

/**
 * Brings a database that ran this fork's first versions of the decimal money, custom currency, rate
 * source, web push and chat migrations to the schema and data the migrations in this folder build.
 * Those first versions carried other names and are no longer in the folder. Their mark is the
 * "Transactions"."refAmountMissing" column; a database without it is left alone.
 *
 * Money: the columns the first decimal migration did not cover go from cents to DECIMAL(36,18), so
 * `20261115100000-money-columns-to-decimal` finds every listed column converted and changes nothing.
 *
 * Currencies: a custom currency holds at most 8 decimals, always has a rate and lives in the user's own
 * "UsersCurrencies" row. Base-currency amounts are required again. Stored rates quoted in a custom
 * currency go away, since they are the inverse of the ones quoted in an ISO currency.
 *
 * `20261120000000-custom-currencies`, `20261121000000-currency-rate-sources` and
 * `20261214000000-create-push-subscriptions` would create what exists already, so this migration records
 * them as applied. The runner checks "SequelizeMeta" before each file and skips them.
 *
 * It stops, with nothing changed, on data it cannot carry over: a missing base-currency amount, or a
 * custom currency without a rate in an ISO currency.
 *
 * `down` does nothing: the first versions of those migrations are gone, so there is no schema to go back to.
 */

const createRealTransactionsViewSql = `CREATE OR REPLACE VIEW real_transactions AS SELECT * FROM "Transactions" WHERE "isPlanned" = false AND "deletedAt" IS NULL;`;

const MAX_DECIMALS = 8;

const CENTS_COLUMNS = [
  { table: 'GoalAccounts', column: 'fixedAmount' },
  { table: 'Goals', column: 'targetAmount' },
  { table: 'Goals', column: 'plannedMonthly' },
  { table: 'Goals', column: 'achievedAmount' },
  { table: 'RefundTransactions', column: 'amount' },
  { table: 'Transactions', column: 'paymentAmount' },
];

const REQUIRED_REF_COLUMNS = [
  { table: 'Accounts', column: 'refInitialBalance' },
  { table: 'Accounts', column: 'refCurrentBalance' },
  { table: 'Accounts', column: 'refCreditLimit' },
  { table: 'Transactions', column: 'refAmount' },
  { table: 'Transactions', column: 'refCommissionRate' },
  { table: 'TransactionSplits', column: 'refAmount' },
];

const COVERED_MIGRATIONS = [
  '20261120000000-custom-currencies.ts',
  '20261121000000-currency-rate-sources.ts',
  '20261214000000-create-push-subscriptions.ts',
];

const BALANCE_CHECK_KEYS = ['systemBalance', 'externalBalance', 'difference', 'absorbedResidual'];

const moneyStatements = (): string[] => [
  // Filled from decimal amounts, so it holds whole units, not cents.
  `ALTER TABLE "Accounts" ALTER COLUMN "seamBalance" TYPE NUMERIC(36,18);`,
  ...CENTS_COLUMNS.map(
    ({ table, column }) =>
      `ALTER TABLE "${table}" ALTER COLUMN "${column}" TYPE NUMERIC(36,18) USING "${column}"::numeric / 100;`,
  ),
  `UPDATE "Accounts" SET "externalData" = jsonb_set(
     "externalData", '{bankConnection,balanceReconciliation}',
     (SELECT jsonb_object_agg(kv.key,
        CASE WHEN kv.key IN (${BALANCE_CHECK_KEYS.map((key) => `'${key}'`).join(', ')}) AND jsonb_typeof(kv.value) = 'number'
          THEN to_jsonb(trim_scale((kv.value #>> '{}')::numeric / 100)) ELSE kv.value END)
      FROM jsonb_each("externalData" #> '{bankConnection,balanceReconciliation}') AS kv))
   WHERE jsonb_typeof("externalData" #> '{bankConnection,balanceReconciliation}') = 'object'
     AND "externalData" #> '{bankConnection,balanceReconciliation}' <> '{}'::jsonb;`,
];

/** Amounts of a currency with more than 8 decimals, rounded; a balance moves by what its transactions moved. */
const roundingStatements = (): string[] => {
  const fine = `(SELECT "code" FROM "Currencies" WHERE "isCustom" AND "digits" > ${MAX_DECIMALS})`;
  const rounded = (column: string) => `"${column}" = round("${column}", ${MAX_DECIMALS})`;

  return [
    `UPDATE "Accounts" AS account SET "currentBalance" = account."currentBalance" + moved."delta"
       FROM (
         SELECT "accountId", sum((round("amount", ${MAX_DECIMALS}) - "amount")
           * CASE WHEN "transactionType" = 'income' THEN 1 ELSE -1 END) AS "delta"
         FROM "Transactions"
         WHERE "currencyCode" IN ${fine} AND NOT "isPlanned" AND "deletedAt" IS NULL
         GROUP BY "accountId"
       ) AS moved
      WHERE moved."accountId" = account."id";`,
    `UPDATE "Accounts" SET ${['initialBalance', 'currentBalance', 'creditLimit', 'seamBalance'].map(rounded).join(', ')}
      WHERE "currencyCode" IN ${fine};`,
    `UPDATE "TransactionSplits" SET ${rounded('amount')}
      WHERE "transactionId" IN (SELECT "id" FROM "Transactions" WHERE "currencyCode" IN ${fine});`,
    `UPDATE "Transactions" SET ${['amount', 'commissionRate', 'cashbackAmount'].map(rounded).join(', ')}
      WHERE "currencyCode" IN ${fine};`,
    `UPDATE "Transactions" SET ${rounded('originalAmount')} WHERE "originalCurrencyCode" IN ${fine};`,
  ];
};

const currencyStatements = (): string[] => [
  ...REQUIRED_REF_COLUMNS.map(({ table, column }) => `ALTER TABLE "${table}" ALTER COLUMN "${column}" SET NOT NULL;`),
  `ALTER TABLE "Transactions" DROP COLUMN "refAmountMissing";`,

  `UPDATE "UsersCurrencies" AS held
      SET "nameOverride" = COALESCE(held."nameOverride", currency."currency"),
          "symbolOverride" = COALESCE(held."symbolOverride", currency."symbol"),
          "decimalsOverride" = LEAST(COALESCE(held."decimalsOverride", currency."digits"), ${MAX_DECIMALS})
     FROM "Currencies" AS currency
    WHERE currency."code" = held."currencyCode" AND currency."isCustom";`,
  `UPDATE "UsersCurrencies" AS held
      SET "nameOverride" = NULL, "symbolOverride" = NULL, "decimalsOverride" = NULL,
          "rateSource" = 'manual', "rateSourceConfig" = NULL, "rateSourceHeadersEncrypted" = NULL
     FROM "Currencies" AS currency
    WHERE currency."code" = held."currencyCode" AND NOT currency."isCustom";`,
  `UPDATE "UsersCurrencies" SET "rateSource" = 'manual' WHERE "rateSource" = 'provider';`,
  // The shared row of a custom code is a stub: the code as its name and the most decimals allowed.
  `UPDATE "Currencies" SET "currency" = "code", "digits" = ${MAX_DECIMALS} WHERE "isCustom";`,
  `ALTER TABLE "Currencies" DROP COLUMN "symbol", DROP COLUMN "createdByUserId";`,

  `ALTER TABLE "UsersCurrencies" DROP CONSTRAINT "UsersCurrencies_decimalsOverride_range";`,
  `ALTER TABLE "UsersCurrencies"
     ADD CONSTRAINT "UsersCurrencies_decimalsOverride_range" CHECK ("decimalsOverride" IS NULL OR "decimalsOverride" BETWEEN 0 AND ${MAX_DECIMALS});`,
  `ALTER TABLE "UsersCurrencies"
     ALTER COLUMN "rateSource" SET DEFAULT 'manual',
     DROP COLUMN "logoUrl",
     DROP COLUMN "rateSourceHttpFingerprint",
     ADD COLUMN "logoDomain" VARCHAR(253),
     ADD COLUMN "logoInitials" VARCHAR(16),
     ADD COLUMN "logoColor" VARCHAR(7),
     ADD COLUMN "logoIcon" VARCHAR(64),
     ADD COLUMN "logoImageId" UUID;`,

  `DELETE FROM "UserExchangeRates" AS stored
     USING "Currencies" AS currency
    WHERE currency."code" = stored."quoteCode" AND currency."isCustom";`,
  `UPDATE "UserExchangeRates" AS stored SET "source" = 'initial'
     FROM "Currencies" AS currency
    WHERE currency."code" = stored."baseCode" AND currency."isCustom"
      AND NOT EXISTS (
        SELECT 1 FROM "UserExchangeRates" AS other
         WHERE other."userId" = stored."userId" AND other."baseCode" = stored."baseCode"
           AND (other."quoteCode", other."effectiveDate") <> (stored."quoteCode", stored."effectiveDate"));`,

  `ALTER TABLE "Goals" ALTER COLUMN "currencyCode" TYPE VARCHAR(16);`,
];

const otherStatements = (): string[] => [
  `ALTER TABLE "PushSubscriptions" DROP COLUMN "expirationTime", DROP COLUMN "userAgent";`,

  `CREATE INDEX "chat_proposals_message_id" ON "ChatProposals" ("messageId");`,
  `CREATE INDEX "chat_proposals_supersedes_id" ON "ChatProposals" ("supersedesId");`,
  `CREATE INDEX "chat_attachments_message_id" ON "ChatAttachments" ("messageId");`,
  `CREATE INDEX "chat_attachments_user_id" ON "ChatAttachments" ("userId");`,

  `UPDATE "UserSettings"
      SET "settings" = ("settings" - 'timeZone')
        || jsonb_build_object('timezone', COALESCE("settings" -> 'timezone', "settings" -> 'timeZone'))
    WHERE "settings" ? 'timeZone';`,
];

const assertConvertible = async ({
  queryInterface,
  transaction,
}: {
  queryInterface: QueryInterface;
  transaction: Transaction;
}): Promise<void> => {
  const count = async (sql: string): Promise<number> => {
    const [row] = await queryInterface.sequelize.query<{ count: number }>(`SELECT count(*)::int AS count FROM ${sql}`, {
      transaction,
      type: QueryTypes.SELECT,
    });
    return row?.count ?? 0;
  };
  const problems: string[] = [];

  for (const { table, column } of REQUIRED_REF_COLUMNS) {
    const missing = await count(`"${table}" WHERE "${column}" IS NULL`);
    if (missing) problems.push(`${missing} "${table}" rows without "${column}"`);
  }

  const unpriced = await count(
    `"UsersCurrencies" AS held JOIN "Currencies" AS currency ON currency."code" = held."currencyCode"
      WHERE currency."isCustom" AND NOT EXISTS (
        SELECT 1 FROM "UserExchangeRates" AS stored JOIN "Currencies" AS quote ON quote."code" = stored."quoteCode"
         WHERE stored."userId" = held."userId" AND stored."baseCode" = held."currencyCode" AND NOT quote."isCustom")`,
  );
  if (unpriced) problems.push(`${unpriced} custom currencies without a rate in an ISO currency`);

  if (problems.length) {
    throw new Error(`adopt-shared-currency-schema: ${problems.join('; ')}. Nothing was changed.`);
  }
};

module.exports = {
  up: async (queryInterface: QueryInterface): Promise<void> => {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const columns = await queryInterface.sequelize.query(
        `SELECT 1 FROM information_schema.columns
          WHERE table_schema = current_schema() AND table_name = 'Transactions' AND column_name = 'refAmountMissing'`,
        { transaction, type: QueryTypes.SELECT },
      );
      if (columns.length === 0) return;

      await assertConvertible({ queryInterface, transaction });

      const statements = [
        dropRealTransactionsViewSql,
        ...moneyStatements(),
        ...roundingStatements(),
        ...currencyStatements(),
        ...otherStatements(),
        createRealTransactionsViewSql,
        ...COVERED_MIGRATIONS.map(
          (name) => `INSERT INTO "SequelizeMeta" ("name") VALUES ('${name}') ON CONFLICT DO NOTHING;`,
        ),
      ];
      for (const sql of statements) await queryInterface.sequelize.query(sql, { transaction });
    });
  },

  down: async (): Promise<void> => {},
};
