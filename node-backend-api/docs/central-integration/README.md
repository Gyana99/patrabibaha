# This website and ChoiceMarriage

The website sends the members who agree to it to ChoiceMarriage.com, and keeps them up to date there. It works for every website that runs this code (Patarabibaha, Gopalabibaha, Teli and later ones). A website differs only in its settings.

The calls are described in the `choicemarriage` repository, folder `backend/node-backend-api/docs/integration`: `API_REFERENCE.md` with request and response examples, `openapi.json` and `postman_collection.json`.

**Status, 23 December 2026:** built and tested on a local computer. Nothing is online yet, and `https://www.choicemarriage.com` does not have the integration API until ChoiceMarriage is deployed.

- [How it works](#how-it-works)
- [What is sent](#what-is-sent)
- [Put it online](#put-it-online-cpanel)
- [Go back](#go-back)
- [Add another caste website](#add-another-caste-website)
- [Solve problems](#solve-problems)
- [Tests](#tests)

## How it works

```
 this website                                                    ChoiceMarriage
 member or admin saves a change
   └ same database transaction → central_sync_outbox
                                    │ worker in the API process
                                    │ reads the current, approved data
                                    ▼
                    HTTPS  /v1/integration/...            →      checks website, key, event id, version
                    X-Sync-Site + Bearer key                     stores the change
                    X-Event-Id + X-Record-Version         ←      result, never member data
 central_sync_member   both user ids, consent, last sync
 central_sync_log      every request with its result
```

- **The website does not depend on ChoiceMarriage.** Registration and approval only write a row to the queue. While ChoiceMarriage cannot be reached, the queue waits and is sent later.
- **One way only.** ChoiceMarriage never sends anything back, and a server that receives members refuses to send. So data cannot go round in a circle.
- **No duplicates.** An event keeps its id on every attempt, and ChoiceMarriage applies it once. If this website loses its list of ids, it asks for the existing one instead of registering the member again.
- **Order.** The events of a member are sent one after the other. An older change never replaces a newer one.
- **Own rules stay.** User ids, plans, prices, payments, package limits, permissions, logos, e-mails and activity history stay on this website. ChoiceMarriage gives these members no free contact views, so its free plan does not go around the package limits here.

| Code | Task |
|---|---|
| `src/services/centralSync/outbox.js`, `hooks.js` | Write events, also for the generic `/save`, `/update`, `/delete` endpoints |
| `src/services/centralSync/integrationPlan.js`, `shared.js` | Which requests an event needs; the only columns that can be sent |
| `src/services/centralSync/integrationSender.js`, `worker.js` | Send, repeat, record the result |
| `src/services/centralSync/members.js` | Consent and the ChoiceMarriage user id |
| `src/controllers/centralSyncAdminController.js` | Maintenance calls of the Super Admin and the member's choice |
| `scripts/central-sync.js` | Maintenance on the server |
| Member website `component/central-sharing` | The member's consent |

The older protocol (`docs/central-sync.md`) is still there with `CENTRAL_SYNC_PROTOCOL=events`. Do not use it for new websites.

## What is sent

Nothing is sent without the member's consent. At the registration the member accepts the terms and the privacy policy, and the **Privacy Policy** page describes the sharing; there is no separate box. **Account → ChoiceMarriage Sharing** lets members change their choice. Members who registered before have not agreed yet. They can agree on that page.

| On this website | On ChoiceMarriage |
|---|---|
| Registration | Registered, pending, not visible |
| Admin approves the member | Approved and visible |
| Profile, family, location, education, occupation, horoscope details, partner preferences | Updated |
| Gender, e-mail, mobile or WhatsApp change accepted | Updated |
| Password set or changed | Nothing. The member uses **Forgot password** on ChoiceMarriage once |
| Photo uploaded | Added as waiting, not visible to members |
| Photo approved | Visible, without this website's watermark |
| Photo rejected | Rejected with the reason, not visible |
| Photo deleted | Removed |
| ID proof, salary slip or horoscope uploaded, verified, rejected or replaced | The status and the reason of a rejection. The file too, once verified, if both sides switched documents on and the member allowed it |
| E-mail, mobile, WhatsApp or gender change requested or rejected | Shown as a request; the profile there does not change |
| Success story submitted, edited, approved, rejected, hidden or deleted | The same; only an approved and published story is public |
| Delete request submitted or rejected | Shown as a request; the profile stays |
| Member unpublished, suspended or published again | Hidden or shown |
| Consent withdrawn | Hidden |
| Delete request approved, or member deleted | Closed and hidden for good |

Everything runs in the background. **Neither the admin panel nor the website shows anything about it**; the member only decides about the consent.

Two settings, off by default, send more. Both sides must switch them on, and the privacy policy must say so:

| Here | On ChoiceMarriage | Effect |
|---|---|---|
| `CENTRAL_SYNC_SEND_DOCUMENTS=true` | `INTEGRATION_ACCEPT_DOCUMENTS=true` | The sharing page asks for a second consent; verified files of members who give it are sent |
| `CENTRAL_SYNC_SEND_PASSWORDS=true` | `INTEGRATION_ACCEPT_PASSWORDS=true` | The stored password hash is sent, never the password |

## Put it online (cPanel)

ChoiceMarriage goes online first (`DEPLOYMENT_GUIDE.md` in its repository). Then, for each website:

1. **Get the key.** On the ChoiceMarriage server, run `node scripts/central-sync-site.js add <website code> "<name>"` in the API folder. Copy the website code and the key. The key is shown once.
2. **Back up** the database and the API folder.
3. **Update the database** in phpMyAdmin (**Import**), in this order, and leave out the ones that were run before:
   1. `database/migrations/20261220_success_story_review.sql`, `20261220_delete_request_review.sql` and `20261221_approval_review.sql` (on MySQL 8 without the words `IF NOT EXISTS`, once)
   2. `database/migrations/20261223_central_sync_outbox.sql`
   3. `database/migrations/20261227_central_sync_members.sql` (on MySQL 8: `20261227_central_sync_members_mysql8.sql`, once)
4. **Upload the backend** made with `npm run build`. Keep the `.env` of the server.
5. **Build and upload both Angular apps** with `npx ng build --configuration production`. Check the addresses in `src/environments/environment.prod.ts` first: they must be the ones of this website.
6. **Add the settings** to the `.env` of the API and restart the Node.js app:

   ```ini
   CENTRAL_SYNC_ENABLED=true
   CENTRAL_SYNC_PROTOCOL=integration
   CENTRAL_SYNC_SITE_ID=gopalabibaha
   CENTRAL_API_BASE_URL=https://www.choicemarriage.com/node-api/
   CENTRAL_API_KEY=
   CENTRAL_SYNC_SEND_DOCUMENTS=true
   CENTRAL_RECEIVER_ENABLED=false
   MEMBER_SYNC_ENABLED=false
   ```

   The key belongs only in this file. Never put it in an Angular project or a repository. `MEMBER_SYNC_ENABLED` is an older copy that sends passwords in plain text; it must stay off.
7. **Check it.** In the API folder, run `node scripts/central-sync.js test`. Then register a test member, approve it, and look for it on ChoiceMarriage. Delete the test member with a delete request.

Update your privacy policy before you switch this on. It has to say that profiles are shared with ChoiceMarriage when the member agrees.

| Setting | Default | Meaning |
|---|---|---|
| `CENTRAL_SYNC_POLL_SECONDS` | 30 | How often the queue is checked |
| `CENTRAL_SYNC_TIMEOUT_MS` | 30000 | Longest wait for an answer |
| `CENTRAL_SYNC_MAX_RETRIES` | 5 | Attempts after a server error. While ChoiceMarriage is not reachable, there is no limit |

## Go back

1. Set `CENTRAL_SYNC_ENABLED=false` and restart. Nothing more is sent, the form no longer asks, and the rest of the website works as before. Members who are on ChoiceMarriage stay there. **Changes made while it is off are not recorded.** After switching it on again, run `node scripts/central-sync.js resync all`.
2. To stop a website from the other side, run `node scripts/central-sync-site.js disable <website code>` on the ChoiceMarriage server.
3. To remove the tables, take a backup and run `20261227_central_sync_members_rollback.sql`. The consents and the sync history are lost.
4. The earlier version of the API also works with the updated database.

## Add another caste website

1. Install this code for the new website with its own database, storage folder, addresses, branding and member id prefix (`prefix_id`), as for the existing websites.
2. Follow [Put it online](#put-it-online-cpanel) with its own website code and key. Never use the key of another website.

No code changes on either side. Each website has its own database, so its admins see only its own members, and ChoiceMarriage refuses a request for another website's member.

## Solve problems

Run these in the API folder on the server:

| Command | Shows or does |
|---|---|
| `node scripts/central-sync.js status` | Settings, queue, number of members |
| `... failed` | Events that were not accepted, with the reason |
| `... member <user id>` | The events of one member |
| `... log <event number>` | The single requests of one event |
| `... retry <event number>` or `retry all` | Sends failed events again |
| `... resync <user id>` or `resync all` | Sends members who agreed completely again |

| Message | What to do |
|---|---|
| Waiting for ChoiceMarriage: not reachable, or HTTP 502 | Nothing. It is sent when ChoiceMarriage answers |
| Missing or wrong X-Sync-Site or API key | Check `CENTRAL_SYNC_SITE_ID` and `CENTRAL_API_KEY`, then restart |
| The e-mail address or mobile number already belongs to another ChoiceMarriage account | The person has an account there or on another caste website. Accounts are not merged. Correct the address if it is wrong, then `retry` |
| Some fields are not valid | Correct the named fields in the profile, then `resync` |
| The photo file is missing on this website | Upload the photo again |
| This user no longer exists on ChoiceMarriage | The member was deleted there. The member cannot be sent again |

After an update of this code, run `resync all` once: it adds stories, waiting photos and requests from before the update.

## Tests

| Test | Result on 23 December 2026 |
|---|---|
| `tests/integration/central-integration.test.js`: this API and the real ChoiceMarriage API as two processes with two databases | 22 of 22 |
| All other backend tests, including the older sync | 428 of 428 |
| ChoiceMarriage backend tests | 524 of 524 |
| Production builds of the admin panel and the member website | Both succeed; neither contains the address of the integration API or a key |
| `central-sharing.component.spec.ts` | 3 of 3 |
| All eleven approval pages in a browser | Work; nothing about the synchronization is shown |

The end-to-end test covers registration, approval, updates by member and admin, photos, document status, raw documents and password hashes when switched on, change and delete requests, success stories, consent, activation, deletion, duplicates, a conflict with retry, a wrong key, access to another website's member, and ChoiceMarriage being switched off for a while.

**Not tested:** cPanel and Passenger, real SSL, a real MySQL 8 server, large numbers of members, and the sharing page in a signed-in browser session (its form was tested as a component).

```powershell
node scripts/create-sync-test-db.js YOUR_LOCAL_DATABASE
npx jest --runInBand tests/integration/central-integration.test.js
```

The script copies the table structure and lookup rows, no members, to `choicemarriage_child_sync_test`. The test also needs the code of the `choicemarriage` repository, expected in `../../choicemarriage` next to this one (or set `CENTRAL_BACKEND_PATH`) and its test database `choicemarriage_integration_test`. Without the code, the test is skipped.

`npx ng test` in the member website does not run as a whole: `shared-data-service.service.spec.ts` imports a class that no longer exists. This was so before.
