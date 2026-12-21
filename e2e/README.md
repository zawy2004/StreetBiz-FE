# End-to-end journeys (Playwright)

Vitest (`tests/`) checks one screen at a time against mocked APIs. These journeys run the real
web app against a real StreetBiz-BE and SQL Server, so they catch what only appears when the
parts work together: several accounts acting on the same record, live (SignalR) updates between
browsers, sandbox payments, and tabs of one browser.

| Journey                          | What it proves                                                                                                                                                                                                                                                                                                           |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `01-vendor-onboarding`           | Sign-up with the SMS code, the 4-step registration with both CCCD sides, the ward officer (another browser) confirming the ID and approving, the household seeing it approved.                                                                                                                                           |
| `02-slot-rental`                 | An approved household picks a free slot and applies; the ward approves (contract + permit + fee schedule); the first instalment is paid through the sandbox gateway; the permit QR checks out as valid on the public `/q/:token` page. A second decision on the approved application is refused.                         |
| `03-order-pickup`                | A customer near the stall orders and pays (sandbox); the stall sees the paid order arrive without reloading, accepts, prepares, marks ready and hands over by the pickup code; each step reaches the customer's open order page live.                                                                                    |
| `04-session-across-tabs`         | The sign-in page names the account already signed in; signing out in one tab signs the other tab out with a note.                                                                                                                                                                                                        |
| `05-ward-concurrent-decisions`   | Two officers open the same file; the second, stale decision is refused (409) and the stale page reloads to the real outcome.                                                                                                                                                                                             |
| `06-email-notifications`         | A household proves an email address in its account (the code is read from the API log) and the ward's approval of its registration is mailed to it; with email switched off, the next decision is not. In CI and locally the API has `Email:Enabled=false`, so it logs each mail as `[DEV-EMAIL]` instead of sending it. |
| `08-violation-penalty-complaint` | An officer writes up a violation at a rented slot, hands the record over and the chairman issues the fine; the household sends its Treasury receipt, which the ward checks off; the household complains, the ward accepts and cancels the decision, and a refund of the paid fine opens.                                 |
| `09-fees-and-invoices`           | A household pays the first instalment and, early, the second in the sandbox; each issues an invoice (listed, PDF downloads); the ward sees both collected and records the third paid in cash; the schedule reads 3/3.                                                                                                    |
| `10-renewal-and-transfer`        | A household asks for 90 more days and the ward approves (end date and instalments follow). A household hands its slot to another by the 9 digits after +84, the receiver accepts and, with no overdue fee or unpaid fine (BR-27), the ward approves; the slot and the instalments not yet due are the receiver's.        |
| `11-order-rejected-refund`       | A cart of two dishes adds up and is paid; the stall refuses the order with a reason; the customer sees the reason live and a refund for the whole amount, which the stall's refund list shows too.                                                                                                                       |
| `12-new-stall-menu`              | A household on a new slot opens a stall and adds a dessert and a high-risk dish: buyers see only the dessert until the ward forwards the dish's food-safety file and records a pass. Buyers then see the dish (long name whole), see it sold out, and stop seeing it once removed.                                       |
| `13-community-review-and-report` | A buyer rates a stall 4 stars, then reports from its QR page being charged 50.000 đ for 2 cups posted at 15.000 đ; the server works out the +20.000 đ difference, the ward settles it with that refund, and the buyer reads the outcome.                                                                                 |
| `14-permit-revoked`              | The ward notifies a household that it plans to revoke its slot (the decision stays closed while it may explain); the household explains, the ward revokes, and the public QR page stops calling the permit valid.                                                                                                        |
| `15-admin-lock-account`          | The platform administrator locks a household's account with a reason: the open page is signed out and signing in is refused; the audit log names who did it; unlocked, the household signs in again.                                                                                                                     |
| `16-household-tax`               | A household registered today has nothing overdue; a 1.2 billion đ direct sale moves it over the threshold to group 2, the estimate applies VAT 3% and PIT 1.5% above the threshold, and voiding the entry puts it back.                                                                                                  |
| `17-live-notifications`          | With its home page open, a household's slot application is approved elsewhere: the bell counts it without a reload, the newest notice names the slot, and opening it marks it read.                                                                                                                                      |
| `18-every-screen-opens`          | Smoke: a visitor, a customer, a household, a ward officer and an administrator open every screen of their menus (routes without an id); none crashes, shows "not found" or a failed section, throws a script error or gets a 5xx, and none sends its role elsewhere except the two listed redirects.                     |
| `19-role-boundaries`             | A visitor is sent to sign in and each role is sent home from the other roles' screens; the API answers 401 without a token and 403 for the wrong role; another household cannot read Cô Lan's contract or permit by id.                                                                                                  |
| `20-password-reset-and-lockout`  | Five wrong passwords lock an account for 15 minutes even against the right one; the holder resets the password with the SMS code, the old password stops working and the new one signs in at once.                                                                                                                       |

Journeys create their own households and registrations through the API (`support/api.ts`), so
they can run again on the same database. Journeys 03 and 11 use seeded accounts (`support/env.ts`); journeys that need a household on a
slot rent one through the API (`rentSlot`), so a local database runs out of free slots after many
runs: build it again (below).

## In CI

`.github/workflows/e2e.yml` builds everything from scratch on each pull request: SQL Server in a
container, `db/StreetBiz_SQL_Server.sql` + `db/StreetBiz_Demo_Seed.sql` from StreetBiz-BE
(`develop` by default; pick another ref when running the workflow by hand) +
`e2e/fixtures/e2e-fixture.sql`, the API, the web app, then the journeys. On failure the HTML
report, traces, screenshots, videos and the API log are uploaded as the `e2e-report` artifact
(`npx playwright show-trace <trace.zip>` to step through one).

## On your machine

Never point the API at the shared `StreetBizDB`. Build a throwaway database (LocalDB shown here;
any SQL Server works):

```bash
# from StreetBiz-BE
S="(localdb)\MSSQLLocalDB"
sqlcmd -S "$S" -E -b -Q "CREATE DATABASE [StreetBizDB_E2E]"
sqlcmd -S "$S" -E -I -b -f 65001 -d StreetBizDB_E2E -i db/StreetBiz_SQL_Server.sql
sqlcmd -S "$S" -E -I -b -f 65001 -d StreetBizDB_E2E -i db/StreetBiz_Demo_Seed.sql
sqlcmd -S "$S" -E -I -b -f 65001 -d StreetBizDB_E2E -i ../StreetBiz-FE/e2e/fixtures/e2e-fixture.sql
```

`-f 65001` matters: without it the Vietnamese reference data (ward names) is stored garbled.

Start the API on port 5123 with its console written to a file (Git Bash):

```bash
# from StreetBiz-BE
ASPNETCORE_ENVIRONMENT=Development ASPNETCORE_URLS=http://localhost:5123 \
STREETBIZ_DB_CONNECTION='Server=(localdb)\MSSQLLocalDB;Database=StreetBizDB_E2E;Trusted_Connection=True;TrustServerCertificate=True' \
Sms__Provider=Logging Otp__MaxPerIpPerHour=1000 Payments__SandboxEnabled=true \
Jwt__SigningKey=e2e-only-jwt-signing-key-0123456789abcdef \
Permit__SigningKey=e2e-only-permit-signing-key-0123456789abcdef \
OrderPickup__SigningKey=e2e-only-pickup-signing-key-0123456789abcdef \
Cors__AllowedOrigins__0=http://localhost:4174 \
dotnet run --project src/StreetBiz.API --no-launch-profile > e2e-api.log 2>&1
```

- `Sms__Provider=Logging` is required: the API then writes each OTP to its log instead of texting
  it (a local `appsettings.Development.json` may otherwise send real, paid SMS), and the sign-up
  journey reads the code from that log.
- `Otp__MaxPerIpPerHour` lifts the per-IP OTP limit (10 an hour), which a few runs from
  `127.0.0.1` would otherwise exhaust.

Then, from this repo:

```bash
E2E_API_LOG=../StreetBiz-BE/e2e-api.log npx playwright test          # Playwright's Chromium
E2E_API_LOG=../StreetBiz-BE/e2e-api.log PW_CHANNEL=chrome npx playwright test   # installed Chrome
npx playwright test e2e/tests/03-order-pickup.spec.ts --headed       # watch one journey
npm run e2e:report                                                   # last HTML report
```

Playwright starts the web app itself on port 4174 (live API, sandbox payment buttons on) and
reuses one already running there. First time: `npx playwright install chromium`, unless you
use `PW_CHANNEL=chrome`.

| Variable      | Default                 | Meaning                                 |
| ------------- | ----------------------- | --------------------------------------- |
| `E2E_API_URL` | `http://localhost:5123` | StreetBiz-BE origin (no `/api`)         |
| `E2E_WEB_URL` | `http://localhost:4174` | Where the web app is served             |
| `E2E_API_LOG` | `e2e-api.log`           | The API's console output, for OTP codes |
| `PW_CHANNEL`  | unset                   | `chrome` to use the installed Chrome    |
