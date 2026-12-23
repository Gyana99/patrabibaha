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
| `src/controllers/centralSyncAdminController.js` | Admin page and the member's choice |
| Admin panel `component/central-sync`, member website `component/central-sharing` | Pages |

The older protocol (`docs/central-sync.md`) is still there with `CENTRAL_SYNC_PROTOCOL=events`. Do not use it for new websites.

## What is sent

Nothing is sent without the member's consent. The registration form asks with a box that is not ticked in advance, and **Account → ChoiceMarriage Sharing** lets members change their choice. Members who registered before have not agreed yet. They can agree on that page.

| On this website | On ChoiceMarriage |
|---|---|
| Registration | Registered, pending, not visible |
| Admin approves the member | Approved and visible |
| Profile, family, location, education, occupation, horoscope details, partner preferences | Updated |
| Gender, e-mail, mobile or WhatsApp change accepted | Updated |
| Password set or changed | Nothing. The member uses **Forgot password** on ChoiceMarriage once |
| Photo approved | Photo added, without this website's watermark |
| Photo rejected or deleted | Photo removed |
| ID proof, salary slip or horoscope verified, rejected or replaced | Only the status: none, pending, approved or rejected. Never the file |
| Member unpublished, suspended or published again | Hidden or shown |
| Consent withdrawn | Hidden |
| Delete request approved, or member deleted | Closed and hidden for good |

Pending and rejected photos are never sent. Success stories are not part of the integration.

Two settings, off by default, send more. Both sides must switch them on, and the privacy policy must say so:

| Here | On ChoiceMarriage | Effect |
|---|---|---|
| `CENTRAL_SYNC_SEND_DOCUMENTS=true` | `INTEGRATION_ACCEPT_DOCUMENTS=true` | The forms ask for a second consent; verified files of members who give it are sent |
| `CENTRAL_SYNC_SEND_PASSWORDS=true` | `INTEGRATION_ACCEPT_PASSWORDS=true` | The stored password hash is sent, never the password |

## Put it online (cPanel)

ChoiceMarriage goes online first (`DEPLOYMENT_GUIDE.md` in its repository). Then, for each website:

1. **Get the key.** In the ChoiceMarriage admin panel, open **Settings → Child Websites → Add website**. Copy the website code and the key. The key is shown once.
2. **Back up** the database and the API folder.
3. **Update the database** in phpMyAdmin (**Import**), in this order, and leave out the ones that were run before:
   1. `database/migrations/20261221_approval_review.sql`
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
   CENTRAL_RECEIVER_ENABLED=false
   MEMBER_SYNC_ENABLED=false
   ```

   The key belongs only in this file. Never put it in an Angular project or a repository. `MEMBER_SYNC_ENABLED` is an older copy that sends passwords in plain text; it must stay off.
7. **Check it.** In the admin panel, open **Settings → Central Synchronization** and press **Test connection**. Then register a test member with the box ticked, approve it, and look for it on ChoiceMarriage. Delete the test member with a delete request.

Update your privacy policy before you switch this on. It has to say that profiles are shared with ChoiceMarriage when the member agrees.

| Setting | Default | Meaning |
|---|---|---|
| `CENTRAL_SYNC_POLL_SECONDS` | 30 | How often the queue is checked |
| `CENTRAL_SYNC_TIMEOUT_MS` | 30000 | Longest wait for an answer |
| `CENTRAL_SYNC_MAX_RETRIES` | 5 | Attempts after a server error. While ChoiceMarriage is not reachable, there is no limit |

## Go back

1. Set `CENTRAL_SYNC_ENABLED=false` and restart. Nothing more is sent, the form no longer asks, and the rest of the website works as before. Members who are on ChoiceMarriage stay there. **Changes made while it is off are not recorded.** After switching it on again, press **Send all**.
2. To stop a website from the other side, disable it in **Child Websites** on ChoiceMarriage.
3. To remove the tables, take a backup and run `20261227_central_sync_members_rollback.sql`. The consents and the sync history are lost.
4. The earlier version of the API also works with the updated database.

## Add another caste website

1. Install this code for the new website with its own database, storage folder, addresses, branding and member id prefix (`prefix_id`), as for the existing websites.
2. Follow [Put it online](#put-it-online-cpanel) with its own website code and key. Never use the key of another website.

No code changes on either side. Each website has its own database, so its admins see only its own members, and ChoiceMarriage refuses a request for another website's member.

## Solve problems

**Settings → Central Synchronization** shows all members with their state (Not synchronized, Pending, Synchronized, Failed, Sharing off), the last synchronization, the queue and the reason of each problem, with a **Retry** button. **Requests** lists the single steps of a change.

| Message | What to do |
|---|---|
| Waiting for ChoiceMarriage: not reachable, or HTTP 502 | Nothing. It is sent when ChoiceMarriage answers |
| Missing or wrong X-Sync-Site or API key | Check `CENTRAL_SYNC_SITE_ID` and `CENTRAL_API_KEY`, then restart |
| The e-mail address or mobile number already belongs to another ChoiceMarriage account | The person has an account there or on another caste website. Accounts are not merged. Correct the address if it is wrong, then **Retry** |
| Some fields are not valid | Correct the named fields in the profile, then **Send again** |
| The photo file is missing on this website | Upload the photo again |
| This user no longer exists on ChoiceMarriage | The member was deleted there. The member cannot be sent again |

**Send all** queues every approved member who agreed, 200 at a time.

## Tests

| Test | Result on 23 December 2026 |
|---|---|
| `tests/integration/central-integration.test.js`: this API and the real ChoiceMarriage API as two processes with two databases | 19 of 19 |
| All other backend tests, including the older sync | 428 of 428 |
| ChoiceMarriage backend tests | 515 of 515 |
| Production builds of the admin panel and the member website | Both succeed; neither contains the address of the integration API or a key |
| `central-sharing.component.spec.ts` | 3 of 3 |
| Admin page and registration form in a browser, desktop and phone width | Shown correctly |

The end-to-end test covers registration, approval, updates by member and admin, photos, document status, raw documents and password hashes when switched on, consent, activation, deletion, duplicates, a conflict with retry, a wrong key, access to another website's member, and ChoiceMarriage being switched off for a while.

**Not tested:** cPanel and Passenger, real SSL, a real MySQL 8 server, large numbers of members, and the sharing page in a signed-in browser session (its form was tested as a component).

```powershell
node scripts/create-sync-test-db.js YOUR_LOCAL_DATABASE
npx jest --runInBand tests/integration/central-integration.test.js
```

The script copies the table structure and lookup rows, no members, to `choicemarriage_child_sync_test`. The test also needs the code of the `choicemarriage` repository, expected in `../../choicemarriage` next to this one (or set `CENTRAL_BACKEND_PATH`) and its test database `choicemarriage_integration_test`. Without the code, the test is skipped.

`npx ng test` in the member website does not run as a whole: `shared-data-service.service.spec.ts` imports a class that no longer exists. This was so before.
