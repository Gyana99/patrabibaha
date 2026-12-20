# Live and local compared

"→" shows the state before and after this work. 73 pages were compared side by side. Columns, tiles and buttons are the same, except for the changes listed here.

| Module | Live functionality | Local functionality | Status | Frontend changes | Backend changes | DB changes |
|---|---|---|---|---|---|---|
| Login, logout, session | Sign-in page and session (signed in by the owner) | Works. An expired session returns to sign-in with a message | Working | Central error handling, safe return address, empty-form message | `/adminLogin` accepts text passwords only | None |
| Landing page / Dashboard | Totals, male/female ratio, latest members | Same | Working | Unused chart code removed | None | None |
| All members | 8 tiles, search, filter, paging, bulk actions | Same | Working | Filter keeps its condition on page 2; last page reachable | None | None |
| Premium / Free / Expired / Suspended / Deleted members | Lists with search, paging, mail, upgrade, delete | Same | Working | Search conditions, confirm dialogs, stale rows | None | None |
| Spotlight / View spotlight | Lists; the filter button has no code behind it | Filter works | Partially implemented → fixed | Filter connected | None | None |
| Online user | Opens an empty page | List with search and paging | Missing → implemented | Screen written | None | None |
| Create user | 5-step form | Same form; saving not tested | Unable to verify (opens, not submitted) | None | None | None |
| Member detail and edit | Not opened: the page writes when it opens | Opens without errors | Not working → fixed | Dropdowns broke when any caste, gotra or star was unpublished | None | None |
| Phone / Email validation | Lists, approve | Same | Working | List went blank while typing | None | None |
| Active to paid / Upgrade plan | Lists, plan dialog | Same | Working | Search, messages in the dialogs | Admin only | None |
| Login activity, Contact view, Horoscope view | Lists | Same | Working | Type-to-filter, error display | None | None |
| Like activity, Ignore activity, Marriage, Home event, Login event | In the live code, but the live account has no permission for them | Work | Unable to verify on live; working locally | Filter on likes; marriage checks every step; home event could not be added | None | None |
| Chat view | Opens | Opens | Working | None | None | None |
| Country, State, City | Lists, add, edit, publish, delete | Same | Not working → fixed | State and city could never be added; bulk delete wrote to the wrong table; deleting a state removed cities of other countries | Lookup writes need an admin | None |
| Other master data (14 screens) | Lists, add, edit, publish, delete | Same | Working | Blank and duplicate names refused; messages corrected | Income writes need an admin | None |
| Message content | List, add, edit | Same; saving not tested | Unable to verify (opens, not submitted) | Stale rows | None | None |
| Privacy, Terms, About, Contact, Prefix ID, Home content, Social media | Edit forms | Same | Working | Wrong messages corrected | Writes need an admin | None |
| Logo, Banner, Watermark, Barcode, Home icon | Upload, publish, delete | Same | Partially implemented → fixed | File type and size checks; banner failed without an order number | Clear messages; mail works without a published logo | None |
| Plans: view, add, edit, type | Present | Same | Not working → fixed | Numbers are checked | A new plan was reported as saved but was not | None |
| Coupon | Opens; the list is empty | Works | Not working → fixed | The form wrote to a column that does not exist; it now uses the existing amount and percentage columns | None | None |
| Manual profile matching | List and match page | Same | Working | Search conditions | None | None |
| Approvals: member, photo, ID, horoscope, salary slip, success story, delete request | Lists and actions | Same | Working | Upload needs a member and an image | None | None |
| Approvals: gender, e-mail, mobile, WhatsApp | Lists, pending button | Same | Partially implemented → fixed | Own number no longer counts as a duplicate; half-finished requests can be closed; the old value in the gender mail was wrong | None | None |
| Bulk e-mail | 11 tiles, image, send | Same | Partially implemented → fixed | The "Online" tile had no code | One unknown address no longer stops the batch | None |
| Bulk SMS | 8 tiles; the button says "Send Email" | Recipient lists work; sending is disabled with a notice | Partially implemented | Lists written. There is no SMS gateway in the live code, Lumen or Node | API missing (no SMS provider) | None |
| Banner advertisement | List, add, publish, delete | Works; migration applied locally, still needed on the server | Database changes required | Image checks | Admin only | Table `advertisement` |
| Support ticket / Feedback | Lists, view, reply | Same | Not working → fixed | Search and paging called a missing function; "Resolved" was saved as "Work on it" | Reply failed when no logo is published | None |
| Database backup | List of tables, button | Same; the server switch is off | Partially implemented | Clear message when it is off | Present, off by default | None |
| Sales report | List, Excel download | Same; the Excel file was not opened | Working | Type-to-filter | None | None |
| Role management / Sub-admin | Account form and list | Works | Partially implemented → fixed | Sub-admin creation; one permission rule for menu and pages | Only a super admin can change admin accounts or read their passwords | None |
| Change password from admin end | List with a password column | Needs the two gate passwords on the server | Partially implemented | Messages, minimum length | Uses the existing `ADMIN_GATE_*` settings | None |
| 37 entries marked under construction (Staff, Franchise, Lead generation, templates, payment gateways and others) | Show "under construction" | Same | Missing on both sides | None: there is no description, API or table to build from | None | None |
| Firebase Setting menu entry | Dead link | Same | Missing on both sides | None | None | None |
