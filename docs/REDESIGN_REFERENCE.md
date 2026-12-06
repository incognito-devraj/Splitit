# Redesign Reference

This document is the behavior contract to keep visible during UI/UX work. It describes what redesigns must preserve; it does not prescribe visual styling.

## Navigation and route states

- Public entry: `/login`.
- Authenticated user without any group: `/onboarding`.
- Authenticated group member: dashboard `/`, `/expenses`, `/members`, `/reports`, `/settings`, `/groups`, `/discover`.
- Users may hold multiple groups; every group-scoped screen and API mutation must act on the selected active group.
- Preserve loading, optimistic session restoration, API failure, empty, pending-request, success and authorization-denied states.

## Core interactions to preserve

- Google login, logout, silent profile refresh, access-token refresh and session recovery.
- Group create, invite join, public discovery/request/cancel, request status, admin approval/rejection, switching and leaving.
- Expense payer and participant selection, guest names, category, amount, notes, detail/history, edit and soft-delete.
- Displayed balance sign and paise rounding, suggested settlement edges, settlement request/approve/reject/history.
- Summary totals/charts/WhatsApp sharing; export and clear controls with proper admin access and clear confirmation.
- Responsive/mobile navigation, keyboard/dialog behavior, accessible labels, and existing cache invalidation after writes.

## Data and integration rules

- The API remains the authority for identity, membership, permissions and financial calculations.
- Keep the response conventions and API client behavior (`frontend/src/lib/api/client.ts`, `endpoints.ts`).
- Do not use demo `frontend/src/lib/store.ts` as the production source; app screens use backend APIs.
- Query keys include active group identity. On group change, no old group's cached data may be presented as current.
- Guest balances are part of the zero-sum model. Hiding guest entries must not silently lose their liability from totals.
- Preserve optimistic/cached user group membership behavior until its redirect races are addressed deliberately.

## Useful implementation locations

| Concern | Source |
|---|---|
| Route guards and startup data prefetch | `frontend/src/routes/__root.tsx` |
| Main shell and navigation/group switcher | `frontend/src/components/AppShell.tsx`, `BottomNav.tsx` |
| Dashboard | `frontend/src/routes/index.tsx`, `components/dashboard/` |
| Expense interactions | `frontend/src/routes/expenses.tsx`, `AddExpenseSheet.tsx`, `EditExpenseDialog.tsx`, `ExpenseDetailDialog.tsx` |
| Membership and groups | `frontend/src/routes/groups.tsx`, `members.tsx`, `onboarding.tsx`, `discover.tsx` |
| Reports/settings | `frontend/src/routes/reports.tsx`, `settings.tsx`, `AdminControls.tsx` |
| API and auth state | `frontend/src/lib/api/`, `frontend/src/lib/auth.ts` |
| Financial behavior | `backend/src/services/balance.service.ts`, `expense.service.ts`, `settlement.service.ts` |

## Baseline

Source baseline at audit start: `main` commit `0bde11de51dc24d7d3e169befbf662cb3227c123`. Keep this commit/tag as the comparison point when visual redesign begins. See [KNOWN_ISSUES.md](KNOWN_ISSUES.md) for baseline validation gaps.
