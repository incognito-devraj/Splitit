import { z } from 'zod';
import { CATEGORIES } from '../models/Expense.model';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid ID');
const categoryEnum = CATEGORIES as unknown as [string, ...string[]];
const money = z.number({ invalid_type_error: 'Amount must be a number' })
  .positive().max(1_000_000)
  .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-7, 'Amount must use at most 2 decimal places');
const splitDetailsSchema = z.array(z.object({
  member: objectId,
  amount: z.number().finite().nonnegative().max(1_000_000)
    .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-7, 'Share must use at most 2 decimal places'),
})).max(50).optional();

export const createExpenseSchema = z.object({
  body: z.object({
    title:      z.string().trim().min(1, 'Description is required').max(200),
    category:   z.enum(categoryEnum, { errorMap: () => ({ message: 'Invalid category' }) }),
    splitMethod: z.enum(['equal', 'unequal', 'percent', 'shares']).default('equal'),
    amount:     money,
    paidBy:     objectId.optional(), // optional — defaults to the logged-in user
    sharedWith: z.array(objectId).min(0).max(50).default([]),
    guestNames: z
      .array(z.string().trim().min(1).max(100))
      .max(20, 'Maximum 20 guests per expense')
      .default([]),
    splitDetails: splitDetailsSchema,
    notes:      z.string().trim().min(1, 'Description is required').max(500),
  }).refine(
    (d) => d.sharedWith.length + d.guestNames.length >= 1,
    { message: 'Expense must have at least 1 participant (member or guest)' },
  ).superRefine((d, ctx) => {
    if (!d.splitDetails) {
      if (d.splitMethod !== 'equal') {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Custom split methods require per-member amounts', path: ['splitDetails'] });
      }
      return;
    }
    const ids = d.splitDetails.map((entry) => entry.member);
    const uniqueIds = new Set(ids);
    const selectedIds = new Set(d.sharedWith);
    const sumCents = d.splitDetails.reduce((sum, entry) => sum + Math.round(entry.amount * 100), 0);
    if (d.guestNames.length > 0 || ids.length !== d.sharedWith.length || uniqueIds.size !== ids.length || ids.some((id) => !selectedIds.has(id))) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Split entries must match selected members and cannot include guests', path: ['splitDetails'] });
    }
    if (sumCents !== Math.round(d.amount * 100)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Member split amounts must add up to the expense total', path: ['splitDetails'] });
    }
  }),
});

export const updateExpenseSchema = z.object({
  params: z.object({ id: objectId }),
  body: z.object({
    title:      z.string().trim().min(1, 'Description is required').max(200).optional(),
    category:   z.enum(categoryEnum).optional(),
    amount:     money.optional(),
    sharedWith: z.array(objectId).min(0).max(50).optional(),
    guestNames: z.array(z.string().trim().min(1).max(100)).max(20).optional(),
    notes:      z.string().trim().min(1, 'Description is required').max(500).optional(),
  }).refine(d => Object.keys(d).length > 0, { message: 'Provide at least one field to update' }),
});

export const expenseIdSchema = z.object({
  params: z.object({ id: objectId }),
});

export const listExpensesSchema = z.object({
  query: z.object({
    category:  z.enum(categoryEnum).optional(),
    startDate: z.string().optional(),
    endDate:   z.string().optional(),
    page:      z.string().regex(/^\d+$/).transform(Number).optional(),
    limit:     z.string().regex(/^\d+$/).transform(Number).optional(),
    _t:        z.string().optional(), // cache-bust param — ignored
  }),
});
