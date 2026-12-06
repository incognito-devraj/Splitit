# User Flows

## First visit and sign-in

1. Visitor opens `/login`; Google Identity Services returns an ID token.
2. Frontend sends it to `POST /api/auth/google`.
3. Backend verifies it, finds or creates the user, then returns profile and access/refresh tokens.
4. Frontend stores credentials and `/` routes users to the dashboard when they have a group, or `/onboarding` otherwise.
5. On later visits, persisted session state unlocks the UI optimistically and `/api/auth/me` refreshes the profile. A 401 triggers refresh-token rotation and retry; refresh failure clears credentials and navigates to login.

## Create a group

1. From onboarding or group management, enter group name and optional description.
2. `POST /api/groups/create` creates group and invite code, assigns creator as admin/member and selects it as active.
3. Client refreshes profile/group data and opens the group dashboard.

## Join an existing group

**Invite flow:** enter invite code and member type/message; request is submitted. The user can check status or cancel while pending. An admin approves/rejects. Approval adds membership and sets the group active for that user.

**Discover flow:** search public groups, choose request type and optional message, submit or cancel. Admins review requests from members/admin controls.

Direct `POST /api/groups/join` also exists for invite-code joining; UI primarily uses the approval request flow.

## Switch or leave groups

1. Open group switcher/list.
2. Select one of the user's memberships; `PATCH /api/groups/active` sets it as `User.groupId`.
3. API requests thereafter resolve the active group from the current user record.
4. Leaving removes the active group from the user's memberships. Admin handoff/empty-group behavior is enforced in the group service; data remains group-scoped.

## Record an expense

1. Choose category/title, amount, payer, members sharing the expense, optional guest names, and notes.
2. Client loads members and saved guest names to support selection/autocomplete.
3. `POST /api/expenses` checks group membership and amount/category/participants, resolves guests, computes per-person split metadata and records a created audit event.
4. Dashboard, expense list and reports invalidate/refetch affected queries; balances are derived on demand.

## Edit or remove an expense

1. Open an expense detail and choose edit/delete.
2. `PUT /api/expenses/:id` validates editable fields, checks access/ownership policy, updates split data and records old/new audit snapshots; `DELETE` marks it deleted and records a deletion audit event.
3. Deleted expenses are excluded from totals and balances; history can be queried through `GET /api/expenses/:id/history`.

## Settle a balance

1. Member chooses a recipient and amount, optionally adding a note.
2. `POST /api/settlements/request` creates a pending settlement.
3. Recipient or admin approves/rejects it. Only approved settlement amounts affect calculated balances.
4. Settlement history is available via `GET /api/settlements`.

## View reports / clear records

1. Reports page loads group summary, categories, expenses and balances; summary includes shareable WhatsApp text.
2. An administrator can export report text or invoke clear expenses after the UI confirmation.
3. Clear is destructive to the group's expense/settlement history and should be treated as an administrative reset.

## Frontend route map

`/login`, `/onboarding`, `/` (dashboard), `/expenses`, `/members`, `/reports`, `/settings`, `/groups`, `/discover`. Authentication and group guards/redirects are implemented in `frontend/src/routes/__root.tsx` and individual routes.
