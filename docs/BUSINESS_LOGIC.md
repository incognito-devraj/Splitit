# Business Logic

## Authentication and active group

Google ID tokens are verified with the configured client ID. The backend looks up users by Google subject, links legacy email accounts, or creates an account. Access tokens carry user/email/role/group context; middleware reloads the user and takes current role/active group from MongoDB. Refresh JWTs are persisted, rotated one-use at a time, and TTL cleaned after expiry. A user's current group is `User.groupId`; memberships are `User.groupIds` plus `Group.members`.

## Group membership and roles

Group creator becomes admin. Invite-code direct join and join-request approval are separate paths. Public discovery requires `isPublic`; approval adds the user to group membership and changes their active group. Admin-only actions include settings, invite regeneration, transfers, removal, request resolution and clearing; authorization is enforced in route middleware and/or service checks. Leaving a group removes membership and updates active group; group service handles admin succession/empty membership cases.

## Expense split and balance calculation

1. Expense amount is converted to integer paise (`round(amount × 100)`).
2. Amount is split over the recorded total participant count; integer quotient is used and leftover paise are distributed one by one to participants.
3. Payer receives credit for the full amount; registered participants receive debits for their shares.
4. Guest participants receive guest debits keyed by normalized guest name. Those amounts offset the corresponding payer credit, making the total across account and guest balances zero.
5. Deleted expenses are omitted. Approved settlements are applied to the relevant users' net positions; pending/rejected settlements do not change balances.

Balance sign: positive means the person should receive money; negative means they owe. `totalPaid`, `totalOwed` and `netBalance` are derived, not persisted. Debt simplification greedily matches most-indebted and most-credit positions into suggested payment edges; this changes presentation only, not stored obligations.

## Expenses and audit trail

Services validate payer and selected members against the active group, resolve guest names to group records, and write `ExpenseAudit` snapshots for create/update/delete. Deletion is soft (`isDeleted`, `deletedAt`) and history remains queryable. Expense updates recalculate stored participant/split metadata. Access policy for edits/deletes is implemented in `expense.service.ts` and should be retained during redesign.

## Settlement lifecycle

Settlement requests must be valid users in the group and a positive amount. A request is pending until the intended recipient or eligible administrator resolves it. Approval sets status/resolution time and affects computed balances; rejection records status without affecting balance. Settlement records represent payments and do not mutate source expenses.

## Reporting and data reset

Summary service aggregates expense totals and categories and composes WhatsApp-friendly text from group balances/debt suggestions. Monthly summary filters by calendar month/year. Report export produces text for the group. Clear-expenses is an admin-only reset of expense/settlement history; preserve its confirmation and authorization semantics in UI changes.

## Transaction boundaries

Group and expense services use MongoDB sessions for operations that must update related records atomically where supported by the deployed MongoDB topology. Local standalone MongoDB may not support transactions; verify deployment/test setup before changing those flows.
