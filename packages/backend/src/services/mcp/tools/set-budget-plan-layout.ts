import { FEATURES } from '@bt/shared/types';
import { recordId } from '@common/lib/zod/custom-types';
import { setLayout } from '@services/budget-plans/line-groups';
import { setLayoutBodySchema } from '@services/budget-plans/zod-schemas';

import { defineTool } from '../define-tool';

const bodyShape = setLayoutBodySchema.shape;

export const setBudgetPlanLayoutTool = defineTool({
  name: 'set_budget_plan_layout',
  toolset: 'budget-plans',
  access: 'write',
  feature: FEATURES.budget_plan,
  description:
    'Reorder the groups of a budget plan and move lines between groups in one call. groups must list every group of the plan once (ids from get_budget_plan_period, in its groups), in the order to show them, each with its lineIds in order; ungroupedLineIds lists the lines outside any group. A line may appear at most once overall; lines left out keep their placement. Anything else is refused and nothing changes. Returns { updated: true, planId }. Needs a plan that includes budget plans.',
  input: {
    planId: recordId().describe('Budget plan ID (from list_budget_plans)'),
    groups: bodyShape.groups.describe(
      'Every group of the plan, once, in display order. Each is { id, lineIds }: the lines in it, in display order',
    ),
    ungroupedLineIds: bodyShape.ungroupedLineIds.describe('Lines that sit in no group, in display order'),
  },
  validate: ({ args }) => {
    const { planId, ...layout } = args;
    return { planId, ...setLayoutBodySchema.parse(layout) };
  },
  run: async ({ userId, args }) => {
    await setLayout({ userId, ...args });

    return { updated: true, planId: args.planId };
  },
});
