# Local projects before this work

## Structure

| Part | Technology | Notes |
|---|---|---|
| `Patarabibaha-Admin` | Angular 14 | Menu and permissions in `src/config/config.json`; API calls mostly through `src/app/script/api-parameter.ts` |
| `node-backend-api` | Node 22, Express 5, mysql2, JWT | 113 documented paths |
| `backed-api` | Lumen 10 | Reference only, unchanged |
| Database | MariaDB 10.4 | 76 tables in `choicemarriage_migrated` |

The generic endpoints exchange encrypted bodies. The passphrase is part of the browser code, so this is not real protection. Access rules on the server are what counts.

## Starting condition

- Git was clean at commit 2165307.
- The Angular production build passed.
- MySQL was not running and one of its system tables (`mysql.columns_priv`, empty) was damaged. It was repaired and MySQL started. No project data was involved.
- The table `advertisement` was missing.

## Problems found

15 functions were missing or could not work, and 35 faults were found in others (reports 04 and 05). The main causes:

1. Database fields that were not sent or do not exist (state, city, coupon, home event).
2. Buttons and search boxes that called functions which do not exist (tickets, feedback, bulk e-mail, filters).
3. Failures that were ignored or shown as success.
4. API rules taken over from Lumen that trusted every signed-in member.

## Pages

The local admin has the same 121 menu entries as live, 37 of them under construction.
