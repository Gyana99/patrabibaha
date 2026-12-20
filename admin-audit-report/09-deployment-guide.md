# Deployment

## 1. Before

1. Back up the production database and the `storage` folder.
2. Keep copies of the current admin site and API folders.
3. Try the steps on a test site first.

## 2. Database

```
mysql -u USER -p DATABASE < database/migrations/admin_functionality_upgrade.sql
```

It can be run twice without harm.

## 3. Node API

Use `admin-audit-report/backend-deployment-package/`. Its `README.md` has the steps, the settings and the rollback. An existing installation needs no `npm install`.

For a new installation use the full package made by `npm run build` in `node-backend-api/dist/`, then `npm ci --omit=dev` and a new `.env` based on `.env.example`.

`CORS_ORIGINS` must contain the address of the admin site. Otherwise the browser blocks every request.

## 4. Angular admin

1. Check the addresses in `Patarabibaha-Admin/src/environments/environment.prod.ts`. They currently point to patarabibaha.com, not choicemarriage.com.
2. Run `npm run build` in `Patarabibaha-Admin`.
3. Upload the contents of `dist/patarabibaha-admin`. Make sure the server has the `.htaccess` that sends all addresses to `index.html`.

## 5. Check

Sign in. Open All Members, Banner Adv and Role Management. Add and delete one test entry in master data. Look at the API log.

## 6. Roll back

1. Put back the old admin site and API folders, or use `rollback-originals` from the package.
2. Restart Node.
3. The new table can stay.

