import { recordId } from '@common/lib/zod/custom-types';
import { createController } from '@controllers/helpers/controller-factory';
import { requestTimezone } from '@controllers/helpers/request-timezone';
import { queueCsvImport } from '@services/import-export/csv-import/csv-import-queue';
import { z } from 'zod';

import {
  accountMappingValueSchema,
  categoryMappingValueSchema,
  columnMappingConfigSchema,
  importExecuteRequestBaseSchema,
  tagMappingValueSchema,
} from './shared-schemas';

export const executeImportController = createController(
  z.object({
    body: z.object({
      fileContent: z.string(),
      delimiter: z.string(),
      columnMapping: columnMappingConfigSchema,
      accountMapping: z.record(z.string(), accountMappingValueSchema),
      categoryMapping: z.record(z.string(), categoryMappingValueSchema),
      tagMapping: z.record(z.string(), tagMappingValueSchema).optional(),
      skipDuplicateIndices: z.array(z.number()),
      skipUnpriceableIndices: z.array(z.number()).optional(),
      defaultAccountId: recordId().optional(),
      defaultCategoryId: recordId().optional(),
      timezone: z.string().optional(),
      // Shared balance-recalculation fields (`recalculateBalance`), tied to
      // `ImportExecuteRequestBase` by a drift guard in `./shared-schemas`.
      ...importExecuteRequestBaseSchema.shape,
    }),
  }),
  async ({ user, body, req }) => {
    const {
      fileContent,
      delimiter,
      columnMapping,
      accountMapping,
      categoryMapping,
      tagMapping,
      skipDuplicateIndices,
      skipUnpriceableIndices,
      defaultAccountId,
      defaultCategoryId,
      timezone,
      recalculateBalance,
    } = body;

    // Stores the header's zone for a user who has none, and the import reads it from the settings.
    // The `UTC` fallback is nobody's choice, so it is not passed on to be recorded on the rows.
    await requestTimezone({ req });

    const jobId = await queueCsvImport({
      userId: user.id,
      fileContent,
      delimiter,
      columnMapping,
      accountMapping,
      categoryMapping,
      tagMapping,
      skipDuplicateIndices,
      skipUnpriceableIndices,
      defaultAccountId,
      defaultCategoryId,
      timezone,
      recalculateBalance,
    });

    return {
      data: { jobId },
    };
  },
);
