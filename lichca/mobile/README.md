# Lịch Ca Manager (iOS)

A standalone, manager-only Expo/React Native app for managing the roster through the existing API. This folder is isolated from the GitHub Pages frontend and Cloudflare Worker. It does not use Manus-managed app, database, or backend services.

## Local development

Requirements: Node.js 20+, npm, and (for a simulator/device build) Xcode and CocoaPods on macOS.

```sh
cd lichca/mobile
npm install
npm run check
npx expo start
```

Open the project with Expo Go for UI/API development, or build a native iOS project with `npx expo prebuild --platform ios` and run it with Xcode. The API URL is set to `https://lichca-api.phaivan6593.workers.dev` in `App.tsx`. The manager code is entered at runtime and is never stored in source. The issued API token is stored using iOS Keychain via `expo-secure-store`; logout removes it.

Login requires the roster employee code and manager code. The app rejects non-manager roles even if login succeeds. Schedule mutations are only sent after local validation, and both Excel and PDF imports always present a validation preview followed by an explicit confirmation before PUT.

## iOS shift reminders

After a schedule is loaded, the app automatically asks for iOS notification permission; no notification toggle is shown in the UI. When permission is granted, it creates local notifications one hour before each upcoming numeric shift (`HHMM_number`). Each notification includes the shift time, the number of employees, and their names. These are local device notifications, so they continue to fire while the app is closed and do not require a push server or APNs token.

iOS limits the number of pending local notifications. The app keeps the nearest 64 reminders and refreshes that list when the schedule changes or the app returns to the foreground. The first permission prompt must still be accepted by the user in iOS; if it is denied, open iPhone Settings → Notifications → Lịch Ca Manager to enable it.

## Uploading next month's schedule early

The manager can upload the next 21-to-20 schedule before the current period ends. In **Công cụ**, use **Nhập Excel tháng sau** or **Nhập PDF tháng sau**. The file is validated against the next period's dates and saved as a separate schedule; it does not replace the currently active period. The API automatically serves the matching period to users when that period begins.

## Excel and PDF interchange

Use `.xlsx` files, first worksheet, with one header row and one employee per following row. Required leading columns are `eid`, `name`, `department` in that order, followed by every date column in chronological order from the 21st through the 20th. Exported files use `YYYY-MM-DD`; legacy `DD/MM`, Excel date cells, and day-number headings are also accepted only when every column matches the selected cycle's exact month/day sequence. A wrong year/month, missing/extra/reordered date column, wrong identity-column order, or non-empty shift cell beyond the period is rejected before confirmation. The importer never shifts or truncates extra ca values and never converts an unsupported ca code into an empty cell.

- Blank / empty string
- `0600_9`, `0830_9`, `1400_9`, `2200_9`
- `RDO`, `PH`, `AL`, `AL/TIL`, `BD`, `SL`, `TIL`, `TIL/AL`
- Các mã ca theo giờ dạng `HHMM_số`, ví dụ `1730_9` hoặc `0600_10`

The app checks the period dates, duplicate IDs, employee ID membership in the current roster, employee name match, shift length, and every shift code before enabling confirmation. An imported workbook replaces the full server roster for its period; omissions are not silently filled. Export creates the current period workbook; “Mẫu kỳ mới” creates a blank-shift workbook for the next 21-to-20 period.

The **Nhập PDF** action reads the same one-page, text-layer roster PDF format as the web app. PDF text extraction happens locally on the iPhone through PDF.js; the file is not uploaded. The app detects the 21–20 day columns and department sections, previews all parsed employees, checks the period and shift codes, warns about roster differences, and requires confirmation before replacing the server schedule. Scanned/image PDFs and multi-page PDFs are not supported. Summary totals and legends outside the employee day cells are intentionally ignored, matching the web importer.

## Codemagic iOS build

The app uses Expo SDK 57.0.23+ with `expo-build-properties` scene support enabled. This is required for the UIKit `UIScene` lifecycle used by iOS 27. After pulling source changes, create a fresh native build and sign/install that new IPA; updating GitHub does not update an already installed iPhone app.

The repository-root `codemagic.yaml` contains workflow `lichca-manager-ios`. In Codemagic, connect repository `729719/729719.github.io` and select this workflow. The workflow runs Expo prebuild and CocoaPods on macOS, archives the iOS app without signing, and packages an **unsigned** `LchCaManager-unsigned.ipa` artifact for ESign. It also creates `LchCaManager-unsigned.zip`, which contains that IPA, and preserves the `.app` and `.xcarchive` artifacts. No signing credential values are committed.

Download the IPA artifact from the completed Codemagic build and import it into your ESign signing flow. An unsigned IPA is not installable until ESign signs it with a valid certificate/provisioning profile and any required device registration. If instead you want Codemagic to produce a directly installable IPA, configure your Apple Developer Team, distribution certificate/private key and matching provisioning profile for bundle ID `com.lichca.manager` in Codemagic, then enable signing/export there. This project has not been signed or submitted.

## Security and generated files

`.gitignore` excludes local environment files, signing keys/profiles, credentials, dependencies, Expo state, native build output, and generated app/archive/IPA files. Never place the manager code, real roster, tokens, or credentials in this repository or in screenshots/logs. The API itself remains the authorization boundary; the app's manager-only UI is not a substitute for server-side permissions.
