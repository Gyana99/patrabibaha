# Advertisement banners – implementation notes (2026-12-18)

## 1. What existed before (Lumen + old Angular)
- Table `advertisement`: `image`, `status` (0/1), `type` (position 1/2/3), `global` (1 = everywhere, 0 = city-wise), `country`, `state`, `city` (JSON list), `created_At`, `expirydate`.
- Images: `storage/Advertisement/banner/<uniqid>.<ext>`.
- Admin `/banner-adv`: upload (create only), position, expiry date, global/city-wise, bulk publish / unpublish / delete, list.
- Lumen `POST /bannerAdv` (create). Everything else went through the generic CRUD endpoints.
- Public site: raw SQL (`UNION` + `city LIKE '%…%'`) from the browser via `/dynaquayunsequary` / `/unsecuredFatchquary`.
- **Never supported:** redirect URL, edit, view, display order, start date. Expiry was **not** checked on the public site.

## 2. Gaps found and fixed
| Gap | Fix |
|---|---|
| No redirect URL / clickable banners | `redirect_url` column, admin field, banners wrapped in links |
| No edit / view | Admin Edit (all fields + optional image replacement), View popup, per-row publish toggle |
| No display order / start date | `sort_order`, `start_date` columns + admin fields |
| Expired ads still shown publicly | API filters `start_date <= today <= expirydate` |
| Public site sent raw SQL with interpolated city names | New `GET /advertisements` endpoint (parameterised, safe columns only) |
| Find Matches loaded **footer (type 2)** ads when no city was known | Loads type 3 ("After Login") |
| Ads waited for the geolocation prompt (never shown if ignored) | Global ads load at once; city ads are added when the city is known |
| Delete left image files behind | `POST /bannerAdvDelete` removes the files |
| City multiselect called `selectCity(array)` on change; search interpolated text into SQL | Fixed / escaped |

## 3. Position mapping (`advertisement.type`)
| type | Admin label | Where it shows |
|---|---|---|
| 1 | Top on Success story | Home page – slider above "How it works" |
| 2 | Top on Footer | Home page – slider above the footer |
| 3 | After Login | Member area – Find Matches page (shown after sign-in) |

Multiple ads in one position become an autoplay slider (dots, loop); one ad = static banner; none = section hidden.

## 4. API endpoints (Node.js)
| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET/POST | `/advertisements?type=1,2&cities=A,B` | public | Active, started, unexpired ads; global + matching cities; returns only `id,type,title,image,redirect_url,sort_order` |
| POST | `/bannerAdv` | admin JWT | Create (legacy body still accepted; plus `title`, `redirect_url`, `sort_order`, `start_date`, `status`) |
| POST | `/bannerAdvUpdate` | admin JWT | Edit `{ id, …fields, image? }` – replaces and deletes the old image file |
| POST | `/bannerAdvDelete` | admin JWT | Delete `{ whereConditions: [ids] }` + image files |
| POST | `/makeActinForMultipulData` | admin JWT | Bulk publish / unpublish (unchanged) |

Validation: image content-checked (JPG/PNG/GIF/WEBP/BMP, size limit), position 1–3, valid dates (start ≤ expiry), redirect URL must be `http(s)://…` or a site path `/…` (`javascript:`, `data:`, `//host` refused), cities required unless global.

## 5. Database
`database/migrations/advertisement_redirect_upgrade.sql` (rollback: `advertisement_redirect_rollback.sql`). Adds `title`, `redirect_url`, `sort_order`, `start_date`, `updated_At`. Idempotent, MySQL + MariaDB. Existing rows untouched. **Already applied to the local `choicemarriage_migrated` DB.**

## 6. Files
Backend: `node-backend-api/src/controllers/advertisementController.js` (new), `src/routes/index.js`, `src/controllers/uploadController.js` (old `bannerAdv` moved out), `tests/unit/advertisement.test.js` (new).
Admin: `src/app/pages/banner-adv/banner-adv.component.{ts,html,scss}`, `src/app/services/common.service.ts`.
Public: `src/app/services/advertisement.service.ts` (new), `src/app/pages/home/home.component.{ts,html,scss}`, `src/app/component/findmatches/findmatches.component.{ts,html,scss}`.
Backup of the originals + table dump: `_backup_advertisement_2026-12-18/` (git-ignored).

## 7. Production deployment
1. Back up the DB, then run `mysql -u USER -p DB < database/migrations/advertisement_redirect_upgrade.sql`.
2. Deploy `node-backend-api` (new controller + routes) and restart the Node process (pm2 / Passenger).
3. `ng build` both Angular apps (production config uses `environment.prod.ts`: images from `https://patarabibaha.com/storage/Advertisement/banner/` on the public site, `https://patarabibaha.com/storage/…` on admin) and upload `dist/`.
4. Make sure `storage/Advertisement/banner/` exists and is writable by the Node process (`UPLOAD_PATH`).
5. Smoke test: `curl https://patarabibaha.com/node-api/advertisements?type=1,2,3`.

Expiry/start dates are compared with "today" in `APP_TIMEZONE` (currently UTC). Set `APP_TIMEZONE=Asia/Kolkata` if ads must switch exactly at Indian midnight (this also affects other PHP-style dates in the API, so check before changing).
