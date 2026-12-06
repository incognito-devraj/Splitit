# Features and Workflows

This inventory describes behavior implemented by the current client and API.

| Feature | User workflow | Backend behavior and data |
|---|---|---|
| Google sign-in/session | Sign in with Google; app restores cached session and refreshes profile; logout clears local credentials. | Verify Google ID token, find/link/create `User`, issue access/refresh JWTs; rotate/revoke refresh records. `User`, `RefreshToken`. |
| Onboarding and groups | Create a group, join with invite code, request membership, or browse public groups; pending requests may be canceled. | Group creation makes creator admin/member; joining and request approval updates membership and active group. `Group`, `User`, `JoinRequest`. |
| Multiple groups | View groups, select active group, leave a group. | Membership is represented on `Group.members` and `User.groupIds`; `User.groupId` identifies active group. `groupId` remains as a compatibility field. |
| Group administration | Admin edits name/description/public visibility, regenerates invite code, transfers admin, removes members, reviews join requests. | Role checks and group ownership checks in middleware/service; membership/admin references updated. |
| Group discovery | Search public groups, inspect member count and own request state, submit/cancel request with permanent/occasional type and optional message. | Paginated public-group search and request state; duplicate pending requests blocked by a partial unique index. |
| Expense management | Add expense with category, amount, payer, selected members, optional guest names and notes; inspect, edit or delete entries. | Expense validation, group-member verification, guest resolution/autocomplete, audit snapshots, soft deletion. `Expense`, `GuestParticipant`, `ExpenseAudit`. |
| Guest participation | Enter a guest name on an expense; existing group guest names can be selected on later entries. | Guest is a group-scoped participant without a Splitit account. Its share offsets payer credit in the balance calculation; guest balance appears as an entry. |
| Balances | View each user's paid/owed/net amounts and suggested simplified repayments. | Recompute from nondeleted expenses and approved settlements; monetary split uses paise internally, then debt edges simplify net positions. |
| Settlements | Owing member requests a payment; recipient or group admin approves/rejects; group can view history. | Pending settlements do not alter balances; approved ones do. `Settlement`. |
| Dashboard | See group summary, balance overview, recent expenses, quick expense action and category charts. | Queries group, balances, expenses and category summary; React Query caches/prefetches group data. |
| Reports | Review totals, category chart, member balance and expense data; generate/share WhatsApp text. | Summary endpoints derive report values; generated report export is available from group API. |
| Export and clear | Admin exports report text or clears financial records from group administration/report controls. | Export text assembled from group, expenses, balances and settlements. Clear operation is guarded by service-level admin validation and removes expense/settlement financial data. |
| Settings | Review current group and leave it; group settings/admin tools also appear in group/report UI. | Current group and membership APIs; leaving changes active membership. |

## Expense categories

`food`, `grocery`, `electricity`, `wifi`, `rent`, `gas`, `maid`, `water`, `lend`, `treat`, `transport`, `tuition`, `waterbill`, `gasbill`, `other`.

## Access roles

Roles are `admin` and `member` at the user level. Group routes use the active group; selected management operations require the active group's admin. Some admin services perform their own ownership/role check rather than relying only on `requireAdmin` middleware (notably export/clear); consult [API_DOCUMENTATION.md](API_DOCUMENTATION.md).
