# Open points

## Act on these first

1. **Sign-in weakness in the old Lumen API.** The password is compared loosely (`==`) in `backed-api` (`AuthController.php:31`, `loginController.php:25`), so sending `true` instead of a password passes the check. Node had the same fault and is fixed. Any server that still runs this Lumen code is probably affected, including live; this was not tried. Fix: check that the password is text and compare with `===`.
2. **Admin passwords are stored as plain text.** Change them and store them hashed (optional step in the migration).
3. **Member data and the encryption passphrase are in the Git repository** (`DB/`, `backed-api*/`). Everyone with access to the repository has them. Remove them from the history and change the passphrase.
4. **Change the admin password** that was shared for this work.

## Decisions needed

| Point | What is needed |
|---|---|
| Bulk SMS | An SMS provider and an account |
| 37 menu entries under construction, and Firebase Setting | A description of what each should do, or removal from the menu |
| Password gate | `ADMIN_GATE_FIRST_PASS` and `ADMIN_GATE_SECOND_PASS` on the server |
| Database backup button | `ENABLE_DB_BACKUP_ENDPOINT=true`, if wanted |
| Production address | Confirm patarabibaha.com in `environment.prod.ts` |

## Remaining risks

- Members' passwords are stored as MD5. When an admin resets one, it is also stored as plain text and shown in the password list.
- A signed-in member can still change other members' rows through `/update`, as in Lumen. Closing this needs changes to the public website, which was out of scope.
- The password reset mail uses an address sent by the browser. It should come from the server's settings.
- Deleting one country or state removes its states and cities permanently. The bulk delete only hides them.
- A changed admin role takes effect after the next sign-in, at most 12 hours later.
- The public website builds its city search without escaping names. Not changed.

## Not verified

See "Not tested" in report 08 and "Not verified on live" in report 01.
