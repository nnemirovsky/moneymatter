import { recordId } from '@common/lib/zod/custom-types';
import { dismissDuplicateSuggestion } from '@services/transactions/reconciliation/duplicate-suggestions';

import { defineTool } from '../define-tool';

export const dismissDuplicateSuggestionTool = defineTool({
  name: 'dismiss_duplicate_suggestion',
  toolset: 'review',
  access: 'write',
  description:
    'Mark a suggested pair as not duplicates, so neither list_duplicate_suggestions nor a later scan offers it again. Nothing is merged or deleted; dismissing twice is harmless; a merged or stale suggestion is refused. Returns { id, status: "dismissed" }.',
  input: {
    suggestionId: recordId().describe('ID of the suggestion from list_duplicate_suggestions'),
  },
  run: async ({ userId, args }) => {
    const { id, status } = await dismissDuplicateSuggestion({ userId, id: args.suggestionId });

    return { id, status };
  },
});
