import { recordId } from '@common/lib/zod/custom-types';
import { serializeAccountGroups } from '@root/serializers/account-groups.serializer';
import { getAccountGroups, getAccountsInGroup } from '@services/account-groups';
import { z } from 'zod';

import { defineTool } from '../define-tool';
import { slimAccountGroupsForMcp } from '../serializers';

export const getAccountGroupsTool = defineTool({
  name: 'get_account_groups',
  toolset: 'groups-templates',
  access: 'read',
  description:
    'List the user\'s account groups (folders for organizing accounts). Groups nest: the result is a flat list in which every group has parentGroupId (null for a top-level group), a path of group names from the top (for example "Savings > Emergency"), childGroups (id and name) and its accounts. Each account is a short summary (id, name, type, accountCategory, currencyCode, currentBalance, status), or the full get_accounts shape with includeAccountDetails. An account sits in at most one group. With accountIds, parent groups that hold none of those accounts are left out, and a path that starts with "…" has a parent missing from the list. With groupId, returns only { groupId, accountIds } for that group.',
  input: {
    groupId: recordId()
      .optional()
      .describe(
        'Return only the ids of the accounts in this group. Cannot be combined with includeArchived, accountIds or includeAccountDetails.',
      ),
    includeArchived: z.boolean().optional().describe('Include archived accounts inside the groups. Default: false.'),
    accountIds: z
      .array(recordId())
      .optional()
      .describe('Only the groups that contain at least one of these accounts (a group shows just those accounts).'),
    includeAccountDetails: z
      .boolean()
      .optional()
      .describe(
        'Give each embedded account its full get_accounts fields (reference-currency balances, credit limit, excludeFromStats). Default: false, a short summary per account.',
      ),
  },
  validate: ({ args }) => {
    const { groupId, ...listArgs } = args;
    if (groupId && Object.values(listArgs).some((value) => value !== undefined)) {
      throw new Error('groupId cannot be combined with includeArchived, accountIds or includeAccountDetails.');
    }
    return args;
  },
  run: async ({ userId, args: { groupId, includeArchived, accountIds, includeAccountDetails } }) => {
    if (groupId) {
      const groupings = await getAccountsInGroup({ groupId, userId });
      return { groupId, accountIds: groupings.map((grouping) => grouping.accountId) };
    }

    const groups = await getAccountGroups({ userId, includeArchived, accountIds });
    return slimAccountGroupsForMcp(serializeAccountGroups(groups), { includeAccountDetails });
  },
});
