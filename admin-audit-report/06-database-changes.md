# Database

## Required change

| Change | Why | Effect on existing data |
|---|---|---|
| Create table `advertisement` if it does not exist | Banner advertisement cannot list or save without it | None |

Scripts: `database/migrations/admin_functionality_upgrade.sql` and `admin_functionality_rollback.sql`, both commented. The rollback renames the table and keeps its rows.

**Status: applied to the local database `choicemarriage_migrated` (port 3306) on 16 December 2026, after a test on a copy.** The database went from 76 to 77 tables; member and admin counts did not change. Not applied on any server.

## Optional change (commented out in the script)

Widen `admin.Password` to 255 characters, so that admin passwords can be stored as bcrypt hashes. The API already accepts them.

## Solved without a schema change

| Table | Problem | Solution |
|---|---|---|
| `coupon_code` | The form used a column `type` that does not exist | Uses `amount`, `persentage`, `amount_type`, `presentage_type` |
| `landing_page_event_pop_up` | `id` is not numbered automatically | The screen sends the next number. Two admins adding at the same moment could get the same one. |
| `state`, `city` | Required columns were not sent | All columns are sent |

## Not changed

No table was dropped, emptied, altered or recreated, and no password was reset. All write tests ran on a separate copy of the database (port 3399) and of the uploads folder.

`apierror` is also missing, but only an unused debug endpoint (`/getsetdata`) refers to it.

## Backup

`D:\xampp\ptrabibaha-backups\2026-12-16\` holds a full SQL dump (32.9 MB), the raw data files and archives of both projects. It contains member data, so keep it private.
