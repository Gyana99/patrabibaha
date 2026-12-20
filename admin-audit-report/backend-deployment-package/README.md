# Node backend deployment package

| Folder | Contents |
|---|---|
| `node-backend-api/` | Complete modified and new files, in their original paths |
| `rollback-originals/node-backend-api/` | The same modified files as they were before this work (commit 2165307) |
| `database/migrations/` | `admin_functionality_upgrade.sql` and `admin_functionality_rollback.sql` |

The `tests/` files are for development only. The server does not need them.

## Dependencies

None added, removed or updated. `package.json` and `package-lock.json` are unchanged, so `npm install` is not needed for an existing installation.

## Environment variables

No new variables. These existing ones affect the admin portal (set them in the server's `.env`; no values are included here):

| Variable | Needed for |
|---|---|
| `JWT_SECRET` | Login tokens. Use a long random value; changing it signs everybody out. |
| `CRYPTO_PASSPHRASE` | Must equal the passphrase in the Angular apps |
| `CORS_ORIGINS` | Must list the admin site's address |
| `UPLOAD_PATH` | The existing `storage` folder; must be writable |
| `ADMIN_GATE_FIRST_PASS`, `ADMIN_GATE_SECOND_PASS` | "Change password from admin end". Empty locally: the screen refuses everyone until both are set. |
| `ENABLE_DB_BACKUP_ENDPOINT` | `true` to make the Database Backup button work. Also needs `DB_BACKUP_DIR` and mysqldump. |
| `MAIL_MAILER`, `MAIL_*` | `smtp` to send real mail, `log` to only write it to the log |

## Deploy

1. Back up the database and the current `node-backend-api` folder.
2. Run the migration. It only adds the table `advertisement`, and only if it is missing:
   `mysql -u USER -p DATABASE < database/migrations/admin_functionality_upgrade.sql`
3. Copy `node-backend-api/src` over the installed folder. Keep the server's `.env`, `node_modules`, `logs` and `uploads`.
4. Restart the Node application.
5. Deploy the new Angular admin build. Either order works, because the API stays compatible with the old admin build.
6. Smoke test: sign in, open All Members, open Banner Adv, publish and unpublish one master-data record.

## Roll back

1. Copy `rollback-originals/node-backend-api/src` over the installed folder.
2. Restart the Node application.
3. The database can stay as it is. `admin_functionality_rollback.sql` is optional; it renames the new table and keeps its rows. Do not run it where `advertisement` existed before the upgrade.
