import { type ClientSession, Types } from 'mongoose';
import { Expense, IExpense, ExpenseCategory } from '../models/Expense.model';
import { ExpenseAudit } from '../models/ExpenseAudit.model';
import { GuestParticipant } from '../models/GuestParticipant.model';
import { User } from '../models/User.model';
import { AppError } from '../middleware/error.middleware';

function rescaleSplitDetails(
  entries: { member: Types.ObjectId; amount: number }[],
  totalAmount: number,
  equally = false,
) {
  const totalCents = Math.round(totalAmount * 100);
  const weights = entries.map((entry) => equally ? 1 : Math.max(0, Math.round(entry.amount * 100)));
  const weightTotal = weights.reduce((sum, weight) => sum + weight, 0);
  if (weightTotal <= 0) return [];
  const raw = weights.map((weight) => totalCents * weight / weightTotal);
  const cents = raw.map(Math.floor);
  let remainder = totalCents - cents.reduce((sum, value) => sum + value, 0);
  const order = raw.map((value, index) => ({ index, fraction: value - cents[index] }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  for (let index = 0; index < remainder; index++) cents[order[index].index]++;
  return entries.map((entry, index) => ({ member: entry.member, amount: cents[index] / 100 }));
}
import { paginate } from '../utils/response';
import { logger } from '../utils/logger';
import { withMongoTransaction } from '../utils/mongo';

// ─── helpers ─────────────────────────────────────────────────────────────────

async function validateMembers(groupId: string, ids: string[], session?: ClientSession): Promise<Types.ObjectId[]> {
  if (!ids.length) return [];
  const gid = new Types.ObjectId(groupId);
  const query = User.find({ $or: [{ groupId: gid }, { groupIds: gid }] }).select('_id');
  if (session) query.session(session);
  const members = await query.lean();
  const memberSet = new Set(members.map((m) => m._id.toString()));
  const invalid = ids.filter((id) => !memberSet.has(id));
  if (invalid.length) throw new AppError(`Users not in group: ${invalid.join(', ')}`, 400);
  return ids.map((id) => new Types.ObjectId(id));
}

/**
 * Resolve guest names → GuestParticipant ObjectIds.
 * Creates new guests if they don't exist yet (upsert by name+group, case-insensitive).
 */
async function resolveGuests(
  groupId: string,
  createdBy: string,
  guestNames: string[],
  session?: ClientSession,
): Promise<Types.ObjectId[]> {
  if (!guestNames.length) return [];

  const ids: Types.ObjectId[] = [];
  for (const rawName of guestNames) {
    const name = rawName.trim();
    if (!name) continue;

    // Case-insensitive upsert
    const guestQuery = GuestParticipant.findOneAndUpdate(
      { groupId: new Types.ObjectId(groupId), name: { $regex: `^${name}$`, $options: 'i' } },
      { $setOnInsert: { name, groupId: new Types.ObjectId(groupId), createdBy: new Types.ObjectId(createdBy) } },
      { upsert: true, new: true },
    );
    if (session) guestQuery.session(session);
    const guest = await guestQuery;
    ids.push(guest._id);
  }
  return ids;
}

// ─── Create ───────────────────────────────────────────────────────────────────

export async function createExpense(
  userId: string,
  groupId: string,
  body: {
    title: string;
    category: ExpenseCategory;
    splitMethod?: 'equal' | 'unequal' | 'percent' | 'shares';
    amount: number;
    splitDetails?: { member: string; amount: number }[];
    paidBy?: string;       // optional — if omitted, defaults to the logged-in user
    sharedWith: string[];
    guestNames?: string[];
    notes: string;
  },
) {
  // Determine who actually paid — defaults to the logged-in user if not specified
  const payerId = body.paidBy ?? userId;

  // Validate paidBy is a real member of this group
  if (payerId !== userId) {
    await validateMembers(groupId, [payerId]);
  }

  // sharedWith is exactly what the user selected — do NOT auto-add the payer.
  // The payer is credited the full amount in the balance engine regardless of
  // whether they appear in sharedWith. Auto-adding them caused incorrect splits:
  // e.g. A pays ₹55 for B only → should be B owes 55, but was split 27.5 each.
  // If the payer wants to share the cost too, they must select themselves explicitly.
  const sharedIds = [...new Set(body.sharedWith)];

  if (sharedIds.length === 0 && (body.guestNames ?? []).length === 0) {
    throw new AppError('Expense must have at least 1 participant (member or guest)', 400);
  }

  const [sharedWithIds, guestIds] = await Promise.all([
    validateMembers(groupId, sharedIds),
    resolveGuests(groupId, userId, body.guestNames ?? []),
  ]);

  const totalParticipants = sharedWithIds.length + guestIds.length;
  const amount = Math.round(body.amount * 100) / 100;
  const splitAmount = Math.round((amount / totalParticipants) * 100) / 100;
  const splitDetails = (body.splitDetails ?? []).map((entry) => {
    const member = sharedWithIds.find((id) => id.toString() === entry.member);
    if (!member) throw new AppError('Split entry references a non-participant', 400);
    return { member, amount: Math.round(entry.amount * 100) / 100 };
  });

  const expenseData = {
    title:             body.title,
    category:          body.category,
    splitMethod:       body.splitMethod ?? 'equal',
    amount,
    paidBy:            new Types.ObjectId(payerId),
    sharedWith:        sharedWithIds,
    splitDetails,
    guestParticipants: guestIds,
    splitAmount,
    totalParticipants,
    notes:             body.notes,
    groupId:           new Types.ObjectId(groupId),
  };

  const expense = await withMongoTransaction('createExpense', async (session) => {
    const options = session ? { session } : {};
    const [created] = await Expense.create([expenseData], options);
    await ExpenseAudit.create([{
      expenseId: created._id,
      groupId:   created.groupId,
      action:    'created',
      editedBy:  new Types.ObjectId(userId),
      oldData:   null,
      newData:   created.toObject(),
    }], options);
    return created;
  });

  logger.info(`Expense created ₹${amount} [${body.category}] paidBy=${payerId} group=${groupId} guests=${guestIds.length}`);
  const created = await populateExpense(expense._id.toString());
  return created ? normaliseExpense(created) : created;
}

// ─── List ─────────────────────────────────────────────────────────────────────

export async function listExpenses(
  groupId: string,
  query: { category?: string; startDate?: string; endDate?: string; page?: number; limit?: number },
) {
  const page  = Math.max(1, query.page  ?? 1);
  const limit = Math.min(500, query.limit ?? 20);
  const skip  = (page - 1) * limit;

  const filter: Record<string, unknown> = { groupId: new Types.ObjectId(groupId) };
  if (query.category) filter.category = query.category;
  if (query.startDate || query.endDate) {
    filter.createdAt = {};
    if (query.startDate) (filter.createdAt as Record<string, Date>).$gte = new Date(query.startDate);
    if (query.endDate)   (filter.createdAt as Record<string, Date>).$lte = new Date(query.endDate);
  }
  // Include ALL expenses (active + soft-deleted) so the history page can show deleted entries

  const [rawExpenses, total] = await Promise.all([
    Expense.find(filter)
      .populate('paidBy',             'name email avatar')
      .populate('sharedWith',         'name email avatar')
      .populate('splitDetails.member', 'name email avatar')
      .populate('guestParticipants',  'name')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Expense.countDocuments(filter),
  ]);

  // Normalise soft-delete fields — old documents won't have them set in MongoDB
  const expenses = rawExpenses.map((e) => {
    (e as Record<string, unknown>)['isDeleted'] = (e.isDeleted ?? false);
    (e as Record<string, unknown>)['deletedAt'] = (e.deletedAt ?? null);
    return e;
  });

  return { expenses, pagination: paginate(total, page, limit) };
}

// ─── Get One ──────────────────────────────────────────────────────────────────

export async function getExpense(expenseId: string, groupId: string) {
  const expense = await populateExpense(expenseId);
  if (!expense) throw new AppError('Expense not found', 404);
  if (expense.groupId.toString() !== groupId) throw new AppError('Expense not in your group', 403);
  return normaliseExpense(expense);
}

// ─── Update ───────────────────────────────────────────────────────────────────

export async function updateExpense(
  expenseId: string,
  groupId: string,
  userId: string,
  isAdmin: boolean,
  updates: {
    title?: string;
    category?: string;
    amount?: number;
    sharedWith?: string[];
    guestNames?: string[];
    notes?: string;
  },
) {
  const expense = await Expense.findById(expenseId);
  if (!expense) throw new AppError('Expense not found', 404);
  if (expense.groupId.toString() !== groupId) throw new AppError('Expense not in your group', 403);
  // Only the person who created (paid for) the expense can edit it
  if (expense.paidBy.toString() !== userId) {
    throw new AppError('Only the person who added this expense can edit it', 403);
  }

  const oldData = expense.toObject();

  if (updates.title    !== undefined) expense.title    = updates.title;
  if (updates.category !== undefined) expense.category = updates.category as ExpenseCategory;
  if (updates.notes    !== undefined) expense.notes    = updates.notes;

  if (updates.amount !== undefined || updates.sharedWith !== undefined || updates.guestNames !== undefined) {
    const newAmount = updates.amount ?? expense.amount;

    let newShared: Types.ObjectId[];
    if (updates.sharedWith) {
      // Do NOT auto-add the payer — respect the explicit selection.
      // Payer gets full credit in balance engine regardless of sharedWith.
      const sharedSet = new Set(updates.sharedWith);
      newShared = await validateMembers(groupId, [...sharedSet]);
    } else {
      newShared = expense.sharedWith as Types.ObjectId[];
    }

    let newGuests: Types.ObjectId[];
    if (updates.guestNames !== undefined) {
      newGuests = await resolveGuests(groupId, userId, updates.guestNames);
    } else {
      newGuests = expense.guestParticipants as Types.ObjectId[];
    }

    const totalParticipants = newShared.length + newGuests.length;
    if (totalParticipants < 1) throw new AppError('Expense must have at least 1 participant', 400);

    const sameMembers = new Set(newShared.map(String)).size === newShared.length
      && newShared.length === expense.sharedWith.length
      && newShared.every((id) => (expense.sharedWith as Types.ObjectId[]).some((oldId) => oldId.toString() === id.toString()));
    const oldGuests = (expense.guestParticipants as Types.ObjectId[]).map((id) => id.toString()).sort();
    const nextGuests = newGuests.map((id) => id.toString()).sort();
    const sameGuests = oldGuests.length === nextGuests.length && oldGuests.every((id, index) => id === nextGuests[index]);
    const preservedSplits = sameMembers && sameGuests && expense.splitDetails?.length === newShared.length
      ? rescaleSplitDetails(
        expense.splitDetails as { member: Types.ObjectId; amount: number }[],
        newAmount,
        expense.splitMethod === 'equal',
      )
      : [];

    expense.amount            = newAmount;
    expense.sharedWith        = newShared;
    expense.guestParticipants = newGuests;
    expense.totalParticipants = totalParticipants;
    expense.splitAmount       = Math.round((newAmount / totalParticipants) * 100) / 100;
    expense.splitDetails      = preservedSplits;
    if (preservedSplits.length === 0) expense.splitMethod = 'equal';
  }

  expense.isEdited = true;
  await withMongoTransaction('updateExpense', async (session) => {
    const options = session ? { session } : {};
    await expense.save(options);
    await ExpenseAudit.create([{
      expenseId: expense._id,
      groupId:   expense.groupId,
      action:    'updated',
      editedBy:  new Types.ObjectId(userId),
      oldData,
      newData:   expense.toObject(),
    }], options);
  });

  const updated = await populateExpense(expenseId);
  return updated ? normaliseExpense(updated) : updated;
}

// ─── Soft Delete ─────────────────────────────────────────────────────────────

export async function deleteExpense(expenseId: string, groupId: string, userId: string, isAdmin: boolean) {
  const expense = await Expense.findById(expenseId);
  if (!expense) throw new AppError('Expense not found', 404);
  if (expense.groupId.toString() !== groupId) throw new AppError('Expense not in your group', 403);
  if (expense.paidBy.toString() !== userId && !isAdmin) {
    throw new AppError('Only the person who added this expense can delete it', 403);
  }
  if (expense.isDeleted) throw new AppError('Expense is already deleted', 400);

  const oldData = expense.toObject();
  expense.isDeleted = true;
  expense.deletedAt = new Date();
  const newData = expense.toObject();
  await withMongoTransaction('deleteExpense', async (session) => {
    const options = session ? { session } : {};
    await expense.save(options);
    await ExpenseAudit.create([{
      expenseId: expense._id,
      groupId:   expense.groupId,
      action:    'deleted',
      editedBy:  new Types.ObjectId(userId),
      oldData,
      newData,
    }], options);
  });

  logger.info(`Expense ${expenseId} soft-deleted by ${userId}`);
}

// ─── Audit History ────────────────────────────────────────────────────────────

export async function getExpenseHistory(expenseId: string, groupId: string) {
  const history = await ExpenseAudit.find({ expenseId: new Types.ObjectId(expenseId) })
    .populate('editedBy', 'name email avatar')
    .sort({ createdAt: -1 })
    .lean();
  return history;
}

// ─── Guest autocomplete ───────────────────────────────────────────────────────

export async function listGroupGuests(groupId: string) {
  return GuestParticipant.find({ groupId: new Types.ObjectId(groupId) })
    .select('name createdAt')
    .sort({ name: 1 })
    .lean();
}

// ─── Internal helper ─────────────────────────────────────────────────────────

function populateExpense(id: string) {
  return Expense.findById(id)
    .populate('paidBy',            'name email avatar')
    .populate('sharedWith',        'name email avatar')
    .populate('splitDetails.member', 'name email avatar')
    .populate('guestParticipants', 'name')
    .lean();
}

function normaliseExpense<T extends { isDeleted?: boolean; deletedAt?: Date | null }>(
  doc: T,
): T & { isDeleted: boolean; deletedAt: Date | null } {
  return { ...doc, isDeleted: doc.isDeleted ?? false, deletedAt: doc.deletedAt ?? null };
}
