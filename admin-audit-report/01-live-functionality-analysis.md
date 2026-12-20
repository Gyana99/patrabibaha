# Live admin portal: what it does

Checked on 16 December 2026 at https://admin.choicemarriage.com, signed in by the site owner.

**How it was inspected.** Each page was opened and only looked at. A block in that browser tab stopped every request other than known read requests. Result: 83 addresses opened, no write attempted, no failed request. No form was submitted and nothing was approved, deleted or changed. The live program code (the public JavaScript file) was also compared with the local build.

**Size.** 31 menu groups and single links with 121 entries. 37 entries only show "under construction". One (Firebase Setting) is a dead link.

**Code comparison.** 179 of 183 screens were identical to the local version before this work. No screen or address exists only on live. The live build dates from 21 September 2024.

## Menu

| Group | Entry | Address | State on live |
|---|---|---|---|
| (single) | Landing Page | `/landing-page` | Present |
| (single) | Dashboard | `/dashboard` | Present |
| User Details | All Members | `/alluserdata` | Present |
| User Details | Premium user | `/primeuser` | Present |
| User Details | Free user | `/freeuser` | Present |
| User Details | Expire user | `/expire-member` | Present |
| User Details | Spotlight members | `/spotlight` | Present |
| User Details | Online user | `/onlineuser` | Present |
| User Details | Suspend user | `/suspenduser` | Present |
| User Details | Delete user | `/deleteddata` | Present |
| User Details | Create User | `/create_user` | Present |
| User Details | Uplode user | `/u-c` | Under construction |
| User Details | Phone Validation | `/phone-validation` | Present |
| User Details | Email Validation | `/email-validation` | Present |
| User membership | Active to paid | `/addtopaid` | Present |
| User membership | Upgrade user plan | `/upgrade` | Present |
| Login Activity | User Website visit activity report | `/u-c` | Under construction |
| Login Activity | User login history | `/login-activity` | Present |
| Login Activity | Contactus View | `/contact-view` | Present |
| Login Activity | Horoscope View | `/horoscope-view` | Present |
| Login Activity | Chatting view | `/chat` | Present |
| Login Activity | Message view | `/chat` | Present |
| Login Activity | Express Interest | `/u-c` | Under construction |
| Login Activity | Member Follow-up Report | `/u-c` | Under construction |
| Login Activity | Member Sales Report | `/u-c` | Under construction |
| Management | Country | `/country-page` | Present |
| Management | Socialmedia | `/socialmedia-page` | Present |
| Management | State | `/state-page` | Present |
| Management | City | `/city-page` | Present |
| Management | Zodiacs | `/zodiacs-page` | Present |
| Management | Nakshatra | `/nakshatra-page` | Present |
| Management | Annualincome | `/annualincome-page` | Present |
| Management | Mother Tongue | `/mother-tongue-page` | Present |
| Management | Employed In | `/employedin-page` | Present |
| Management | Occupation | `/occupation-page` | Present |
| Management | Aditional Eeducation | `/aditional-education-page` | Present |
| Management | Highest Education | `/education-page` | Present |
| Management | Religion | `/religion-page` | Present |
| Management | Cast | `/cast-page` | Present |
| Management | Sub Cast | `/subcast-page` | Present |
| Management | Gotra | `/gotra-page` | Present |
| Management | Designation | `/designation` | Present |
| Management | Like | `/like-page` | Present |
| Management | Message content | `/chating` | Present |
| Management | Chart content | `/u-c` | Under construction |
| Management | Currency management | `/u-c` | Under construction |
| Management | Mobile battery banner | `/u-c` | Under construction |
| UI-Interface | Basic Site Seting | `/u-c` | Under construction |
| UI-Interface | Privacy Policy | `/privacypolicy-page` | Present |
| UI-Interface | Term and Condition | `/termandcondition-page` | Present |
| UI-Interface | About Us | `/aboutus-page` | Present |
| UI-Interface | Contact Us | `/contactus-page` | Present |
| UI-Interface | Prifix Id | `/prifixid-page` | Present |
| UI-Interface | Logo Image | `/logo-page` | Present |
| UI-Interface | Banner Image | `/banner-page` | Present |
| UI-Interface | Water Mark | `/water-page` | Present |
| UI-Interface | Bar Code | `/barcode-page` | Present |
| UI-Interface | Home Page Content | `/home-content` | Present |
| UI-Interface | Home Icon | `/home-icon` | Present |
| UI-Interface | Google Analytics Code | `/u-c` | Under construction |
| UI-Interface | Email Seting | `/u-c` | Under construction |
| UI-Interface | Firebase Setting | `/soci` | Dead link |
| Membership | View Plan | `/viweplan-page` | Present |
| Membership | Add Plan | `/addplan-page` | Present |
| Membership | Type | `/type-page` | Present |
| Membership | Payment option setting | `/u-c` | Under construction |
| Match Making | Manual Profile Matching | `/match-makng-page` | Present |
| Match Making | Auto Profile matching schedule | `/u-c` | Under construction |
| Match Making | Notification schedule | `/u-c` | Under construction |
| Approval Notice | User Approve | `/approve/userapprove-page` | Present |
| Approval Notice | Profile Image Approve | `/approve/profileimagepprove-page` | Present |
| Approval Notice | Id Proof | `/approve/idapprovel-page` | Present |
| Approval Notice | Horoscope | `/approve/Horoscopeapprovel-page` | Present |
| Approval Notice | Video | `/u-c` | Under construction |
| Approval Notice | Success story | `/approve/successstotyapprovel-page` | Present |
| Approval Notice | Delete Request | `/approve/deleterequest-page` | Present |
| Approval Notice | Salary slip | `/approve/salapprovel-page` | Present |
| Approval Notice | Gender change | `/approve/genderchange-page` | Present |
| Approval Notice | Mail id change | `/approve/emailidchange-page` | Present |
| Approval Notice | Mobile No Change | `/approve/mobilechange-page` | Present |
| Approval Notice | Whatsapp no change | `/approve/whatsappchange-page` | Present |
| (single) | Coupone Code | `/deatils-page` | Present |
| Lead Generation | Lead Generation | `/u-c` | Under construction |
| Lead Generation | Leade Follo-up data Report | `/u-c` | Under construction |
| Lead Generation | Lead generation report | `/u-c` | Under construction |
| Staff | Staf role | `/u-c` | Under construction |
| Staff | Staf list | `/u-c` | Under construction |
| Staff | Staf assigned members | `/u-c` | Under construction |
| Staff | Staf unassigned members | `/u-c` | Under construction |
| Staff | Staf assigned lead | `/u-c` | Under construction |
| Staff | Staf unassigned lead | `/u-c` | Under construction |
| Franchise | Franchise List | `/u-c` | Under construction |
| Franchise | Franchise Members | `/u-c` | Under construction |
| Franchise | Franchise assigned members | `/u-c` | Under construction |
| Franchise | Franchise Unassigned members | `/u-c` | Under construction |
| Franchise | Franchise assigned lead | `/u-c` | Under construction |
| Franchise | Franchise unassigned lead | `/u-c` | Under construction |
| Franchise | Franchise Sales Report | `/u-c` | Under construction |
| Payment Gateway | All Payment Getway | `/u-c` | Under construction |
| Payment Gateway | Offline Payment | `/barcode-page` | Present |
| Payment Gateway | Scan & pay | `/u-c` | Under construction |
| Email Configuration | Email Templates | `/u-c` | Under construction |
| Email Configuration | Add Email Templates | `/u-c` | Under construction |
| SMS Configuration | SMS Configuration | `/u-c` | Under construction |
| SMS Configuration | SMS Templates | `/u-c` | Under construction |
| Send Bulk Email and SMS | Send Bulk Email | `/bulkemail` | Present |
| Send Bulk Email and SMS | Send Bulk SMS | `/bulksms` | Present |
| Advertisement | Banner Adv | `/banner-adv` | Present |
| (single) | Wedding Planer | `-` | Empty group |
| Admin Support | Support Ticket | `/support-ticket` | Present |
| Admin Support | Feedback | `/feedback` | Present |
| (single) | Database Backup | `/database-backup` | Present |
| (single) | Report  | `/sales-report` | Present |
| (single) | Role Management | `/role_management` | Present |
| (single) | User View | `/user` | Present |
| (single) | Match Page By Id | `/matches-page` | Present |
| (single) | View Spotlight | `/view-spotlight` | Present |
| (single) | Change Password From Admin End | `/pass` | Present |
| (single) | User Plan Details View | `/plan-Deatils` | Present |
| (single) | Approval | `/approve` | Present |
| (single) | Two Step Verification | `/auth` | Present |

## Observations

- Online user opens as an empty page.
- The coupon list is empty. The deployed coupon form writes to a column that the database does not have.
- The city list showed no rows when it was opened. The cause was not investigated.
- Bulk SMS has a button labelled "Send Email". There is no code that sends SMS.
- Home event, Login event, Marriage, Like activity and Ignore activity are in the code but return "page not found" for the account used, because it has no permission for them.
- "Change password from admin end" shows, as readable text, passwords that an admin has set for members.

## Not verified on live

- Saving, approving, deleting, uploading and sending on any screen (not allowed on production).
- The member detail page and other pages that need a member number. The member page writes to the database when it opens.
- Whether the sign-in weakness in report 10 exists there. It was not tried.
