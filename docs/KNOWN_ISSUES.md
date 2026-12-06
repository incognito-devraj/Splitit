# Known Issues and Audit Findings

Findings below are from source inspection and requested build/test invocations. This is not a claim that every runtime path has been exercised.

## Validation status

- Backend `npm test -- --runInBand`: could not start because dependencies are not installed (`jest` command not found). The Jest script has `--passWithNoTests`; repository listing showed no test files.
- Backend `npm run build`: could not start because `tsc` is not installed in the workspace.
- Frontend `npm run build`: could not start because `vite` is not installed in the workspace.
- Frontend has no `test` script (`npm test` reports missing script).
- `npm` PowerShell shim was blocked by execution policy; commands were rerun with `npm.cmd`. No source files were changed by these attempts. No dependency installation was performed, so actual compile/test results remain unknown.

## Code and operational findings

1. **Duplicate health route:** `backend/src/app.ts` registers `GET /health` once before API docs and again after mounting API routes. The first response is `{success:true,data:{status,env,ts}}`; because it responds without calling `next()`, the later route is unreachable during normal requests. Deployment guide documents yet another response shape. Consolidate only in a separately reviewed application change.
2. **No established release tag:** Git contains no tags, including `v1.0.0`. The audit baseline branch is clean at `0bde11d` and is aligned with `origin/main`.
3. **Verification blocked by absent dependencies:** Build/test failures here mean tools were unavailable, not that the application passed or failed compilation/tests. A stable release should not claim successful validation until dependencies are installed and commands complete.
4. **Multiple membership is denormalized:** membership appears in `User.groupIds`, legacy/current `User.groupId`, and `Group.members`; keep service synchronization and active-group cache handling intact.
5. **Demo store remains in source:** `frontend/src/lib/store.ts` contains seeded members/expenses and a frontend-only balance helper. Current routed application uses APIs, but future UI work must avoid accidentally reconnecting production views to demo state.
6. **Documentation differs from implementation:** root `SPLITO_BUILD_DOC.md` describes older behavior/architecture; verify code before relying on it. `DEPLOY.md` health response does not match the first `/health` route's response.
7. **No migration framework:** model/index changes depend on Mongoose runtime behavior and service backfills (for example legacy group membership). Schema evolution requires care.
8. **Release publication not performed:** GitHub remote is configured, but no remote changes were made during the audit. The current machine did not establish a dependency-validated release candidate.

## Items for follow-up before calling v1.0.0 production-stable

- Install locked dependencies and run backend test/build plus frontend production build in a configured environment.
- Resolve or explicitly accept the duplicate health endpoint behavior and reconcile deployment health documentation.
- Review source findings with runtime smoke tests against a test database, especially group switching, guest zero-sum balances, settlement transitions, and clearing records.
