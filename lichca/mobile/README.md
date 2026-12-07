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

Login requires the roster employee code and manager code. The app rejects non-manager roles even if login succeeds. Schedule mutations are only sent after local validation, and Excel import always presents a validation preview followed by an explicit confirmation before PUT.

## Excel interchange

Use `.xlsx` files, first worksheet, with one header row and one employee per following row. Required leading columns are `eid`, `name`, `department`, followed by every date column in chronological order, formatted exactly `YYYY-MM-DD`, from the 21st through the 20th. Cells under date columns contain exactly one of:

- Blank / empty string
- `0600_9`, `0830_9`, `1400_9`, `2200_9`
- `RDO`, `PH`, `AL`, `BD`, `TIL`

The app checks the period dates, duplicate IDs, employee ID membership in the current roster, employee name match, shift length, and every shift code before enabling confirmation. An imported workbook replaces the full server roster for its period; omissions are not silently filled. Export creates the current period workbook; “Mẫu kỳ mới” creates a blank-shift workbook for the next 21-to-20 period. PDF import is intentionally unsupported.

## Codemagic iOS build

The repository-root `codemagic.yaml` contains workflow `lichca-manager-ios`. In Codemagic, connect the existing repository and select that workflow (or configure the workflow file path as `lichca/mobile/codemagic.yaml` if using a project-scoped configuration). The workflow runs Expo prebuild and creates an **unsigned** iOS `.app` and `.xcarchive`; it deliberately does not create or claim a signed IPA. No signing credential values are committed.

For a directly installable/App Store IPA, you must configure your own Apple Developer Team, distribution certificate/private key and matching provisioning profile/bundle ID (`com.lichca.manager`) in Codemagic, then add a signing/export step or switch to Codemagic's signed iOS workflow. Set any required credentials as Codemagic secure variables or managed signing assets—not in this repository. Alternatively, download the unsigned build and re-sign it with your chosen ESign workflow; ESign compatibility/installability depends on the certificate, provisioning profile, and device registration. This project has not been signed or submitted.

## Security and generated files

`.gitignore` excludes local environment files, signing keys/profiles, credentials, dependencies, Expo state, native build output, and generated app/archive/IPA files. Never place the manager code, real roster, tokens, or credentials in this repository or in screenshots/logs. The API itself remains the authorization boundary; the app's manager-only UI is not a substitute for server-side permissions.
