# Test report

All writes went to a copy of the database and uploads. Mail was only logged, never sent. No payment or SMS service was contacted.

## Summary

| Check | Result |
|---|---|
| Backend tests (Jest) | 99 of 99 pass |
| Backend syntax check and package build | Pass |
| Angular production build | Pass (warnings about import style only) |
| 82 addresses opened, with three searches, page 2, page size and tiles where present | No console error, no failed request |
| Comparison with live, 73 pages | Same columns, tiles and buttons apart from intended changes |
| Phone width (375) and tablet width (768), 19 pages | No sideways overflow. A cut-off button row was found and fixed. |

## Workflows

| Workflow | Result |
|---|---|
| Sign in, sign out, return to the page wanted | Pass |
| Invalid session while working | Pass: message, then sign-in |
| Sub-admin: create, give permission, publish, sign in | Pass: only the granted menus |
| Sub-admin opens a page without permission | Pass: refused |
| Sub-admin asks the API to create an admin, raise its own role or read passwords | Pass: refused |
| Master data on 17 screens: blank, add, duplicate, edit, delete | Pass |
| State and city: add, rename, bulk delete | Pass |
| Plans: blank, text instead of a number, add, edit | Pass |
| Free to Silver, Silver to Gold | Pass, checked in the database |
| Coupon: blank, 150 %, negative, add, duplicate, edit, publish, delete | Pass |
| Change requests: mobile, e-mail, WhatsApp, gender | Pass. The gender test used an unchanged value. |
| Suspend, recover, publish, unpublish, online, offline | Pass |
| Spotlight add and remove; marriage combination | Pass |
| Uploads: logo, banner, watermark, barcode, home icon, advert, horoscope, ID, salary slip, mail image | Pass |
| Uploads: PHP file named as an image, SVG, empty file | Pass: refused |
| Ticket and feedback reply | Pass |
| Home event and login event: add, edit, publish, delete | Pass |
| Bulk mail with one unknown address | Pass: accepted, the address is skipped |
| Password gate and member password reset | The API passes with test values. The screen was not tested with them. |
| Member deletion | The API passes; a member token is refused |

## Not tested

- Real e-mail, SMS and payment.
- Create user to the last step; saving each part of the member detail page; adding a success story; saving in Message content.
- The contents of downloaded Excel and PDF files.
- Database backup with the switch turned on.
- Angular unit tests (`ng test`). They were not run.
- The Node service on the real hosting server.
- Anything that writes on live.
