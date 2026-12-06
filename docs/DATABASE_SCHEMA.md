# Database Schema

MongoDB collections are created by Mongoose models in `backend/src/models/`. ObjectId references are logical references; MongoDB does not enforce relational foreign keys. All collections use timestamps unless stated otherwise. Mongoose JSON transforms generally remove `__v`; `User` also removes `googleId` and emits `activeGroupId` from `groupId`.

## Collections

### User

`name` (required, max 100), `email` (required, lowercase, unique), `avatar`, `googleId` (required, unique), `role` (`admin|member`, default member), `groupId` (active group, nullable ref Group), `groupIds` (membership refs Group), timestamps. `groupId` and `groupIds` have indexes. Group membership is also represented on Group.

### Group

`name` (required, 2–80 chars), `description` (max 300), `inviteCode` (required, uppercase, unique), `adminId` (User ref), `members` (User refs), `isPublic` (default false), timestamps. Indexes: unique invite code, adminId, `{isPublic,name}`.

### Expense

`title` (max 200), `category` (enum), `amount` (>0), `paidBy` (User ref), `sharedWith` (User refs), `guestParticipants` (GuestParticipant refs), `splitAmount`, `totalParticipants`, `notes` (max 500), `groupId`, `isEdited`, `isDeleted`, `deletedAt`, timestamps. At least one member or guest must participate. Indexes: `{groupId,createdAt}`, `{groupId,category}`, `paidBy`, `isDeleted`.

### GuestParticipant

`name` (max 100), `groupId`, `createdBy` (User refs), timestamps. Names are group scoped and matched case-insensitively by service logic. Indexes `{groupId,name}` and `groupId`.

### ExpenseAudit

`expenseId`, `groupId`, `action` (`created|updated|deleted`), `editedBy` (User refs), `oldData` (mixed/null), `newData` (mixed), creation timestamp only. Indexes `{expenseId,createdAt}` and `groupId`.

### Settlement

`fromUser`, `toUser` (User refs), `amount` (>0), `groupId`, `status` (`pending|approved|rejected`, default pending), `note` (max 300), `resolvedAt`, timestamps. Indexes `{groupId,createdAt}`, `fromUser`, `toUser`, `status`.

### JoinRequest

`groupId`, `userId`, `memberType` (`permanent|occasional`), `status` (`pending|approved|rejected`), `message` (max 200), `resolvedBy` (nullable User ref), timestamps. Indexes `{groupId,status}`, `userId`, and unique `{groupId,userId}` only when status is pending.

### RefreshToken

`userId`, `token` (unique), `expiresAt`, creation timestamp only. TTL index on `expiresAt`; userId index. Token record is deleted during rotation/logout.

## Relationships and derived data

```text
User ⇄ Group (membership arrays; active group on User.groupId)
Group → Expense → User payer + User participants + GuestParticipant participants
Expense → ExpenseAudit entries
Group → Settlement → fromUser / toUser
Group + User → JoinRequest
User → RefreshToken
```

No balance collection exists. Balances query active members, nondeleted expenses, approved settlements and group guests. The expense's `totalParticipants`/`splitAmount` are persisted metadata; the balance service uses participant count and total expense amount to compute paise-accurate shares. A guest's liability offsets the payer's credited amount, keeping the group net at zero when all participants are included.

## Integrity considerations

Membership has denormalized references on both User and Group; services keep them in sync. Existing data migration/backfill logic seeds legacy `groupId` into `groupIds` during login/profile/authentication when needed. There is no schema migration framework in the repository; model/index behavior is applied by Mongoose at runtime.
