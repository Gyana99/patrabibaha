# API

Full list: `node-backend-api/docs/openapi.json` (113 paths).

**New endpoints: 0. Updated endpoints: 44.** The missing functions could use existing endpoints.

## Access levels

| Level | How it is checked |
|---|---|
| Public | No token |
| Member or admin | `Authorization: Bearer <token>` |
| Admin | Token issued by `/adminLogin` |
| Super admin | Admin token with role `SUPER_ADMIN`; needed to write to the table `admin` |

## Updated endpoints

| Change | Endpoints |
|---|---|
| Sign-in check | `/adminLogin` |
| Access rules of the generic endpoints | `/fetch`, `/save`, `/save10`, `/update`, `/update10`, `/delete`, `/insertData`, `/getDataFormQuery`, `/dynaquayunsequary`, `/unsecuredFatchquary` |
| Now admin only (403 for members) | `/userActivation`, `/profileValidation`, `/updateEditedPlanDetails`, `/logoUplode`, `/homeLogoUplode`, `/bannerUplode`, `/bannerAdv`, `/waterMark`, `/barCode`, `/uplodeimageadmin`, `/sendData`, `/socialMediaLink`, `/getLoginCount`, `/getLikeCount`, `/makeActinForMultipulData`, `/makeActinForMultipuldeleteData` |
| Writes now need an admin (401) | `/country`, `/state`, `/annual_income`, `/privacypolicy`, `/contactus`, `/termandcondition`, `/aboutus` |
| New plan with a blank Id | `/memberpaln` |
| Work without a published logo; unknown addresses skipped | `/sendMailForChange`, `/sendCustmMail`, `/expiredMail`, `/freeMail`, `/feedback`, `/feedbackAdminEntry`, `/sendExpireMesagewhenpakageexpire`, `/SendMatchaes` |
| Clear upload message | `/eventImageUplode` |

## Generic endpoints used by most admin screens

| Endpoint | Body | Answer |
|---|---|---|
| `POST /fetch` | `{ table, projection, whereConditions }` | `{ success, data }` |
| `POST /save` | `{ table, data }` | `{ success, message }` |
| `POST /update` | `{ table, data, whereConditions }` | `{ success, message }`. `success: false` with "No Data Updated" when nothing changed |
| `DELETE /delete` | `{ table, whereConditions }` | `{ success, message }` |
| `POST /getDataFormQuery` | `{ query }`, SELECT only | `{ success, data }` |

## Plan

`POST /memberpaln` with `{ value: { Id, membership_plan_* } }`. A blank or negative `Id` adds a plan; any other `Id` changes it.

## Errors

| Code | Meaning |
|---|---|
| 200 with `success: false` | Refused or nothing done; see `message` (kept from Lumen) |
| 401 | Token missing, wrong or expired |
| 403 | Signed in, but not allowed |
| 429 | Too many requests |
| 500 | Server error; details are only in the log |
