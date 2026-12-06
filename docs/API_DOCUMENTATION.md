# API Documentation

Base path: `/api`. Unless marked public, requests require `Authorization: Bearer <accessToken>`. JSON responses use `{ success, data, message? }` conventions; errors use `{ success: false, message }`. Zod validators are attached to selected write/list routes. Swagger UI and JSON are enabled outside production at `/api/docs` and `/api/docs.json`.

## Health and authentication

| Method | Path | Access | Behavior |
|---|---|---|---|
| GET | `/health` | Public | Health status. **Currently registered twice** in `app.ts`; the first registration responds and makes the later duplicate unreachable during normal requests. |
| POST | `/auth/google` | Public, rate limited | Body `{ idToken }`; Google sign-in; returns user and token pair. |
| POST | `/auth/refresh` | Public, rate limited | Body `{ refreshToken }`; rotates token pair. |
| POST | `/auth/logout` | Authenticated | Body `{ refreshToken? }`; revoke specified token or all user tokens. |
| GET | `/auth/me` | Authenticated | Current user profile. |

## Groups (`/groups`)

| Method | Path | Access | Behavior |
|---|---|---|---|
| POST | `/create` | Auth | `{ name, description? }`; create group and make caller admin. |
| POST | `/join` | Auth | `{ inviteCode }`; direct invite-code membership. |
| GET | `/mine` | Auth | List memberships. |
| PATCH | `/active` | Auth | `{ groupId }`; switch active membership. |
| GET | `/current` | Auth + active group | Current group details. |
| GET | `/members` | Auth + active group | Group members. |
| POST | `/leave` | Auth + active group | Leave current group. |
| PATCH | `/settings` | Admin + active group | Update name, description and/or `isPublic`; admin limiter. |
| POST | `/transfer-admin` | Admin + active group | `{ newAdminId }`; transfer administration. |
| DELETE | `/member/:id` | Admin + active group | Remove member. |
| GET | `/discover?search=&page=&limit=` | Auth | Search public groups; public limiter. |
| POST | `/invite/regenerate` | Admin + active group | Regenerate invite code. |
| GET | `/export-report` | Active group | Generate report text; admin limiter; service checks permission. |
| POST | `/clear-expenses` | Active group | Clear expense/settlement data; admin limiter; service checks permission. |

## Join requests (`/join-requests`)

All routes authenticated and join-request rate limited.

| Method | Path | Behavior |
|---|---|---|
| POST | `/` | `{ inviteCode, memberType?, message? }`; request via invite code. |
| POST | `/by-group/:groupId` | `{ memberType?, message? }`; request via discovered group. |
| DELETE | `/by-group/:groupId` | Cancel own pending request. |
| GET | `/status?inviteCode=` | Find group and own request status. |
| GET | `/pending` | Active-group pending requests (route requires a group; service visibility is admin-scoped). |
| POST | `/:id/approve` | Approve request for admin's group. |
| POST | `/:id/reject` | Reject request for admin's group. |

Member type: `permanent` or `occasional`; request status: `pending`, `approved`, `rejected`.

## Expenses (`/expenses`)

All require authentication and an active group.

| Method | Path | Behavior |
|---|---|---|
| POST | `/` | Create expense: title/category/amount, optional `paidBy`, member `sharedWith`, optional `guestNames`, notes. |
| GET | `/` | List with optional category/page/limit and pagination metadata. |
| GET | `/guests` | Group-scoped guest name autocomplete. |
| GET | `/:id` | Get one expense. |
| PUT | `/:id` | Update supported expense fields. |
| DELETE | `/:id` | Soft-delete expense. |
| GET | `/:id/history` | Read audit history. |

Category enum is documented in [FEATURES.md](FEATURES.md). Expense values and participant IDs are validated in `backend/src/validators/expense.validator.ts`.

## Balances (`/balances`)

Authenticated + active group.

| Method | Path | Behavior |
|---|---|---|
| GET | `/` | All member/guest totals and net balances; positive means should receive. |
| GET | `/simplified` | Debt-minimized suggested payment edges. |
| GET | `/:userId` | One member balance. |

## Settlements (`/settlements`)

Authenticated + active group.

| Method | Path | Behavior |
|---|---|---|
| POST | `/request` | `{ toUserId, amount, note? }`; create pending payment record. |
| POST | `/:id/approve` | Approve eligible settlement (recipient or admin, per route docs). |
| POST | `/:id/reject` | Reject eligible settlement. |
| GET | `/` | Group settlement history. |

## Summaries (`/summary`)

Authenticated + active group.

| Method | Path | Behavior |
|---|---|---|
| GET | `/` | Group totals, balance summaries, suggested actions and WhatsApp-ready text. |
| GET | `/monthly?year=&month=` | Monthly totals and by-category amounts. |
| GET | `/category` | Category totals/counts. |

## Operational middleware

Global `/api` rate limiting; additional auth and join-request limiting; group/admin guards; body size limit 10 KB; Helmet, CORS, compression, cookie parser and Mongo sanitization. See route modules and `backend/src/app.ts` for exact order. Detailed request constraints live in `backend/src/validators/`.
