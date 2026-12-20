# Node backend: changes

14 files modified (12 of them in `src/`), 1 test file added. No dependency changed. Lumen is unchanged.

| File (under `node-backend-api/`) | Lines +/- | Reason | Endpoint | Details |
|---|---|---|---|---|
| `src/controllers/appController.js` | 2/2 | Feedback reply failed without a published logo | `/feedback`, `/feedbackAdminEntry` | Logo is optional |
| `src/controllers/authController.js` | 15/2 | Admin sign-in accepted `true` as a password | `/adminLogin` | Passwords must be text and are compared exactly. Stored bcrypt hashes also work. |
| `src/controllers/crudController.js` | 24/21 | Sub-admins could change admin accounts and read their passwords | `/fetch`, `/save`, `/update`, `/delete`, `/insertData`, `/getDataFormQuery` | Uses the new access rules; failed queries are logged |
| `src/controllers/lookupController.js` | 15/5 | Any caller could change lookup data | `/country`, `/state`, `/annual_income`, content pages | Insert and update need an admin token (401); reading is unchanged |
| `src/controllers/mailController.js` | 8/6 | No mail without a published logo; one bad address stopped a batch | `/sendMailForChange`, `/sendCustmMail`, `/expiredMail`, `/freeMail`, `/sendData` | Logo is optional; unknown addresses are skipped |
| `src/controllers/memberController.js` | 2/1 | New plans were reported as saved but were not | `/memberpaln` | A blank Id inserts, as in Lumen |
| `src/controllers/planController.js` | 3/5 | Expiry and match mails failed without a published logo | `/sendExpireMesagewhenpakageexpire`, `/SendMatchaes` | Logo is optional |
| `src/controllers/uploadController.js` | 7/4 | Failures only said "Error" | Image upload endpoints | Messages say what is wrong |
| `src/helpers/queryBuilder.js` | 6/0 | Needed by the query check | - | New `tableNames` |
| `src/middleware/jwtAuth.js` | 6/1 | A role check was needed | - | New `isSuperAdmin` |
| `src/routes/index.js` | 13/3 | Members could call admin functions | 16 endpoints, see report 07 | They need an admin token (403) |
| `src/services/accessPolicy.js` | 77/9 | The open query endpoint could be tricked into reading private tables | All generic data endpoints, `/dynaquayunsequary` | Every name in a query is checked. Only a super admin may write to `admin` or read its passwords. |
| `tests/integration/extra.test.js` | 1/1 | Expected text changed | - | New upload message |
| `tests/unit/utils.test.js` | 15/1 | New rules | - | Tests of the query check |
| `tests/integration/admin-security.test.js` | new | Protects the new rules | - | Sign-in, roles, admin-only endpoints, open query endpoint, plans, bulk mail |

## Compatibility

- Addresses, request formats and response formats are unchanged.
- Both Angular apps were searched for the 16 endpoints that are now admin only. The public website does not use them.
- What changes for callers: members get 403 or 401 where they could use admin functions before, and failed uploads return a different text.
