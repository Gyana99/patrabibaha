# Angular admin: changes

131 files modified, 3 added. No dependency was added. Theme and layout are unchanged.

## Functions added or made to work

Adding a plan (7) was fixed in the API, and the banner table (12) in the migration.

1. Online user screen (was an empty page)
2. Sub-admin creation (checks, duplicate check, safe defaults)
3. Adding a state
4. Adding a city
5. Adding, editing and checking coupons
6. Adding a home-page event
7. Adding a membership plan
8. Recipient lists for all 8 bulk SMS tiles
9. "Online" recipients in bulk e-mail
10. Filter button on Spotlight, View spotlight and Like activity
11. Search, paging and page size in Support ticket and Feedback
12. Banner advertisement table (migration)
13. Central handling of failed requests and expired sessions
14. One permission rule shared by menu, login and pages
15. Blank and duplicate checks on master-data screens

## Faults fixed

1. Master data: blank records could be saved after a form reset
2. Bulk delete of states wrote to the country table; deleted countries stayed published
3. Deleting or renaming a state affected cities by name, including other countries
4. The last page of member and bulk e-mail lists could not be reached
5. The All Members filter lost its condition on page 2
6. Search conditions were not grouped, so results ignored the list's own condition (more than 20 lists)
7. Search text with an apostrophe caused an SQL error
8. Type-to-filter blanked 13 lists because of wrong field names
9. 46 list loads kept showing old rows when nothing matched
10. 29 save, update and delete calls gave no message on failure
11. 32 failures were shown as success
12. 31 question dialogs had no Cancel button
13. 17 delete buttons acted without confirmation
14. The gender change mail showed the new value as the old one
15. Contact change requests refused the member's own existing number
16. Half-applied change requests could never be closed
17. A failed step while saving a marriage was not reported
18. Ticket status "Resolved" without details was saved as "Work on it"; replied tickets always returned to "Resolved"
19. Admin account update accepted a blank password
20. Banner upload failed without an order number and lost the date on the second upload
21. Image pickers only showed a browser alert and could submit without an image
22. Member edit, partner preference and filter dropdowns broke when one entry was unpublished
23. Like: adding after Reset updated nothing
24. The plan details page logged an error while loading
25. 127 leftover console statements
26. Action buttons were cut off on phones

## New files

| File | Purpose |
|---|---|
| `src/app/script/image-file.ts` | Reads a chosen image after checking its type and size (5 MB) |
| `src/app/script/member-filter.ts` | Turns the filter dialog's result into a condition for member lists |
| `src/app/services/menu-permission.service.ts` | Decides which menu entries and pages an account gets |

## Modified files

| File (under `Patarabibaha-Admin/`) | Lines +/- | Change |
|---|---|---|
| `src/app/app.module.ts` | 1/1 | No repeated messages |
| `src/app/approve/deleterequest/deleterequest.component.ts` | 20/15 | Search, confirm, stale rows |
| `src/app/approve/emailidchange/emailidchange.component.html` | 1/1 | Change approvals: own value, half-applied requests, mail, field names |
| `src/app/approve/emailidchange/emailidchange.component.ts` | 15/10 | Change approvals: own value, half-applied requests, mail, field names |
| `src/app/approve/genderchange/genderchange.component.html` | 2/2 | Change approvals: own value, half-applied requests, mail, field names |
| `src/app/approve/genderchange/genderchange.component.ts` | 10/6 | Change approvals: own value, half-applied requests, mail, field names |
| `src/app/approve/horoscopeapproval/horoscopeapproval.component.ts` | 8/12 | Upload needs member and image; failure messages |
| `src/app/approve/idproofapproval/idproofapproval.component.ts` | 8/13 | Upload needs member and image; failure messages |
| `src/app/approve/mobilenochange/mobilenochange.component.html` | 1/1 | Change approvals: own value, half-applied requests, mail, field names |
| `src/app/approve/mobilenochange/mobilenochange.component.ts` | 14/24 | Change approvals: own value, half-applied requests, mail, field names |
| `src/app/approve/profileimagepprove/profileimagepprove.component.ts` | 2/5 | Search, messages, required fields |
| `src/app/approve/salapproval/salapproval.component.ts` | 8/12 | Upload needs member and image; failure messages |
| `src/app/approve/successstotyapprovel/successstotyapprovel.component.html` | 1/1 | Search, messages, required fields |
| `src/app/approve/successstotyapprovel/successstotyapprovel.component.ts` | 6/17 | Search, messages, required fields |
| `src/app/approve/userapprove/userapprove.component.ts` | 2/5 | Search, messages, required fields |
| `src/app/approve/whatsappnochange/whatsappnochange.component.html` | 1/1 | Change approvals: own value, half-applied requests, mail, field names |
| `src/app/approve/whatsappnochange/whatsappnochange.component.ts` | 11/8 | Change approvals: own value, half-applied requests, mail, field names |
| `src/app/auth/auth-routing.module.ts` | 2/3 | Permission rule, safe return address, messages, route |
| `src/app/auth/auth.guard.ts` | 7/11 | Permission rule, safe return address, messages, route |
| `src/app/auth/auth.service.ts` | 0/6 | Permission rule, safe return address, messages, route |
| `src/app/auth/changeuserpass/changeuserpass.component.ts` | 2/2 | Password change checks and messages |
| `src/app/auth/login/login.component.ts` | 11/37 | Permission rule, safe return address, messages, route |
| `src/app/auth/subadmincreate/subadmincreate.component.html` | 3/3 | Sub-admin creation rewritten |
| `src/app/auth/subadmincreate/subadmincreate.component.ts` | 88/162 | Sub-admin creation rewritten |
| `src/app/auth/twostepverification/twostepverification.component.html` | 3/3 | Password change checks and messages |
| `src/app/auth/twostepverification/twostepverification.component.ts` | 10/6 | Password change checks and messages |
| `src/app/chat/chat-home-page/chat-home-page.component.ts` | 0/1 | Console output removed |
| `src/app/chatting/massage/massage.component.ts` | 4/0 | Stale rows |
| `src/app/component/alluserdata/alluserdata.component.ts` | 97/115 | Filter paging, page count, stale rows |
| `src/app/component/banner/banner.component.ts` | 14/19 | Image checks, required fields, dates |
| `src/app/component/bulkemailsend/bulkemailsend.component.ts` | 123/86 | Online tile, page count, stale rows |
| `src/app/component/bulksmssend/bulksmssend.component.html` | 5/4 | Recipient lists; sending disabled with notice |
| `src/app/component/bulksmssend/bulksmssend.component.ts` | 40/23 | Recipient lists; sending disabled with notice |
| `src/app/component/component-routing.module.ts` | 2/3 | Dead code or route removed, messages |
| `src/app/component/contactview/contactview.component.ts` | 22/27 | Search, confirm dialogs, field names, stale rows |
| `src/app/component/coupon/coupon.component.ts` | 44/8 | Save, edit, duplicate check, existing columns |
| `src/app/component/databasebackup/databasebackup.component.ts` | 9/1 | Search, confirm dialogs, field names, stale rows |
| `src/app/component/deletedatashow/deletedatashow.component.ts` | 7/5 | Search, confirm dialogs, field names, stale rows |
| `src/app/component/designation/designation.component.ts` | 13/6 | Required, duplicate and delete handling |
| `src/app/component/emailvalidation/emailvalidation.component.html` | 1/1 | Search, confirm dialogs, field names, stale rows |
| `src/app/component/emailvalidation/emailvalidation.component.ts` | 15/6 | Search, confirm dialogs, field names, stale rows |
| `src/app/component/expiremember/expiremember.component.ts` | 45/36 | Search, confirm dialogs, field names, stale rows |
| `src/app/component/feedback/feedback.component.html` | 1/1 | Search and paging, status and reply |
| `src/app/component/feedback/feedback.component.ts` | 22/9 | Search and paging, status and reply |
| `src/app/component/freeuser/freeuser.component.html` | 1/1 | Search, confirm dialogs, field names, stale rows |
| `src/app/component/freeuser/freeuser.component.ts` | 16/14 | Search, confirm dialogs, field names, stale rows |
| `src/app/component/graph-data-view/graph-data-view.component.html` | 2/4 | Dead code or route removed, messages |
| `src/app/component/graph-data-view/graph-data-view.component.ts` | 3/38 | Dead code or route removed, messages |
| `src/app/component/horoscope/horoscope.component.html` | 1/1 | Search, confirm dialogs, field names, stale rows |
| `src/app/component/horoscope/horoscope.component.ts` | 2/0 | Search, confirm dialogs, field names, stale rows |
| `src/app/component/likeprofiledetails/likeprofiledetails.component.html` | 1/1 | Filter, search, field names |
| `src/app/component/likeprofiledetails/likeprofiledetails.component.ts` | 11/10 | Filter, search, field names |
| `src/app/component/likeprofileview/likeprofileview.component.html` | 2/2 | Filter, search, field names |
| `src/app/component/likeprofileview/likeprofileview.component.ts` | 18/9 | Filter, search, field names |
| `src/app/component/loginactivity/loginactivity.component.html` | 1/1 | Search, confirm dialogs, field names, stale rows |
| `src/app/component/loginactivity/loginactivity.component.ts` | 6/8 | Search, confirm dialogs, field names, stale rows |
| `src/app/component/logo/logo.component.ts` | 15/16 | Image checks, required fields, dates |
| `src/app/component/makepaid/makepaid.component.ts` | 6/7 | Search, confirm dialogs, field names, stale rows |
| `src/app/component/marriagecombination/marriagecombination.component.ts` | 33/51 | Every step checked; messages |
| `src/app/component/marriagestatus/marriagestatus.component.ts` | 5/3 | Every step checked; messages |
| `src/app/component/matchmaking/matchmaking.component.ts` | 10/13 | Search, confirm dialogs, field names, stale rows |
| `src/app/component/matchpage/matchpage.component.ts` | 9/8 | Search, confirm dialogs, field names, stale rows |
| `src/app/component/onlineuser/onlineuser.component.html` | 132/1 | Screen written |
| `src/app/component/onlineuser/onlineuser.component.ts` | 89/4 | Screen written |
| `src/app/component/partner-preference/partner-preference.component.ts` | 12/13 | Dropdowns, escaping, filter conditions |
| `src/app/component/phonevalidation/phonevalidation.component.html` | 1/1 | Search, confirm dialogs, field names, stale rows |
| `src/app/component/phonevalidation/phonevalidation.component.ts` | 9/0 | Search, confirm dialogs, field names, stale rows |
| `src/app/component/plan-deatils/plan-deatils.component.ts` | 1/1 | Number check, list loading |
| `src/app/component/primiumuser/primiumuser.component.ts` | 6/7 | Search, confirm dialogs, field names, stale rows |
| `src/app/component/role-management/role-management.component.ts` | 13/4 | Required fields, duplicate check |
| `src/app/component/salesreport/salesreport.component.html` | 1/1 | Search, confirm dialogs, field names, stale rows |
| `src/app/component/salesreport/salesreport.component.ts` | 2/0 | Search, confirm dialogs, field names, stale rows |
| `src/app/component/spotlight/spotlight.component.html` | 1/1 | Filter, search, field names |
| `src/app/component/spotlight/spotlight.component.ts` | 28/14 | Filter, search, field names |
| `src/app/component/suspendeduser/suspendeduser.component.ts` | 32/28 | Search, confirm dialogs, field names, stale rows |
| `src/app/component/ticket/ticket.component.html` | 1/1 | Search and paging, status and reply |
| `src/app/component/ticket/ticket.component.ts` | 20/9 | Search and paging, status and reply |
| `src/app/component/ticket/ticketview/ticketview.component.ts` | 17/25 | Search and paging, status and reply |
| `src/app/component/upgradeuserplan/upgradeuserplan.component.ts` | 8/7 | Search, confirm dialogs, field names, stale rows |
| `src/app/component/user-view/emailphonecheck/emailphonecheck.component.ts` | 6/7 | Dropdowns, escaping, filter conditions |
| `src/app/component/user-view/user-view.component.ts` | 26/29 | Dropdowns, escaping, filter conditions |
| `src/app/component/view-spotlight/view-spotlight.component.html` | 1/1 | Filter, search, field names |
| `src/app/component/view-spotlight/view-spotlight.component.ts` | 28/14 | Filter, search, field names |
| `src/app/component/viewsubfeedback/viewsubfeedback.component.ts` | 1/0 | Search and paging, status and reply |
| `src/app/component/watermark/watermark.component.ts` | 11/14 | Image checks, required fields, dates |
| `src/app/layout/admin/admin.component.ts` | 0/1 | Console output removed |
| `src/app/pages/aboutus/aboutus.component.ts` | 1/1 | Messages |
| `src/app/pages/addional-education/addional-education.component.ts` | 16/7 | Required, duplicate and delete handling |
| `src/app/pages/addplan/addplan.component.ts` | 16/1 | Number check, list loading |
| `src/app/pages/addtype/addtype.component.ts` | 6/2 | Required, duplicate and delete handling |
| `src/app/pages/annualincome/annualincome.component.ts` | 12/5 | Required, duplicate and delete handling |
| `src/app/pages/banner-adv/banner-adv.component.html` | 1/1 | Image checks, required fields, dates |
| `src/app/pages/banner-adv/banner-adv.component.ts` | 8/20 | Image checks, required fields, dates |
| `src/app/pages/barcode/barcode.component.ts` | 11/13 | Image checks, required fields, dates |
| `src/app/pages/caste/caste.component.ts` | 14/8 | Required, duplicate and delete handling |
| `src/app/pages/city/city.component.html` | 2/2 | Add, edit, delete and bulk actions corrected |
| `src/app/pages/city/city.component.ts` | 113/90 | Add, edit, delete and bulk actions corrected |
| `src/app/pages/contactus/contactus.component.ts` | 1/1 | Messages |
| `src/app/pages/contry/contry.component.ts` | 31/17 | Add, edit, delete and bulk actions corrected |
| `src/app/pages/employredin/employredin.component.ts` | 12/5 | Required, duplicate and delete handling |
| `src/app/pages/gotra/gotra.component.ts` | 12/5 | Required, duplicate and delete handling |
| `src/app/pages/highest-education/highest-education.component.ts` | 11/4 | Required, duplicate and delete handling |
| `src/app/pages/homeicon/homeicon.component.ts` | 12/17 | Image checks, required fields, dates |
| `src/app/pages/homepagecontent/homepagecontent.component.ts` | 2/2 | Messages |
| `src/app/pages/homepageevent/homepageevent.component.ts` | 25/6 | Add, required text, stale rows |
| `src/app/pages/likedetails/likedetails.component.ts` | 6/6 | Required, duplicate and delete handling |
| `src/app/pages/loginevent/loginevent.component.ts` | 23/6 | Add, required text, stale rows |
| `src/app/pages/mothertongue/mothertongue.component.ts` | 12/5 | Required, duplicate and delete handling |
| `src/app/pages/occupation/occupation.component.ts` | 13/7 | Required, duplicate and delete handling |
| `src/app/pages/prifixid/prifixid.component.ts` | 1/1 | Messages |
| `src/app/pages/privacypolicy/privacypolicy.component.ts` | 1/1 | Messages |
| `src/app/pages/religion/religion.component.ts` | 13/6 | Required, duplicate and delete handling |
| `src/app/pages/socialmedia/socialmedia.component.ts` | 12/12 | Messages |
| `src/app/pages/state/state.component.ts` | 47/17 | Add, edit, delete and bulk actions corrected |
| `src/app/pages/subcaste/subcaste.component.ts` | 13/6 | Required, duplicate and delete handling |
| `src/app/pages/termand-condition/termand-condition.component.ts` | 2/2 | Messages |
| `src/app/pages/viweplan/viweplan.component.ts` | 11/10 | Number check, list loading |
| `src/app/pages/zodiacs/zodiacs.component.ts` | 4/5 | Required, duplicate and delete handling |
| `src/app/script/api-parameter.ts` | 75/40 | Error handling, duplicate and blank checks |
| `src/app/services/common.service.ts` | 0/1 | Console output removed |
| `src/app/shared/approvalviwe/approvalviwe.component.ts` | 12/18 | Search, messages, required fields |
| `src/app/shared/fillter-modal/fillter-modal.component.ts` | 30/114 | Dropdowns, escaping, filter conditions |
| `src/app/shared/image-view-operation/image-view-operation.component.ts` | 2/0 | Dead code or route removed, messages |
| `src/app/shared/member-payment-processing-task/member-payment-processing-task.component.ts` | 3/0 | Failure messages |
| `src/app/shared/nav-bar/nav-bar.component.ts` | 7/68 | Uses the shared permission service |
| `src/app/shared/search/search.component.ts` | 2/1 | Apostrophes in searches |
| `src/app/shared/side-nav/side-nav.component.ts` | 5/55 | Uses the shared permission service |
| `src/app/shared/upgrade-payment-process-task/upgrade-payment-process-task.component.ts` | 3/0 | Failure messages |
| `src/app/shared/view-page-for-membershipplan/view-page-for-membershipplan.component.ts` | 4/0 | Failure messages |
| `src/app/utils/authorization.interceptor.ts` | 51/2 | Central errors and expired session |
| `src/styles.scss` | 9/1 | Button rows wrap on small screens |

`src/environments/environment.prod.ts` also shows as modified: its addresses now point to patarabibaha.com. That edit was made at 22:49 on 16 December, is not part of this work, and was left as it is.
