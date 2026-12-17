# Appstore voor ambtenaren

A static store of offline apps. Each app builds to one HTML file with its JavaScript, CSS, and WASM inlined. Someone can download that file and open it via `file://`. `dist/` is the site you publish.

## Security reviews

We are looking for security auditors and penetration testers to review and test these apps. You are invited to test them: the source is in `apps/`, every app is a single self-contained HTML file that runs offline from `file://`, and the build and browser checks in `npm run build` and `npm run check-offline` describe the guarantees we try to enforce.

If you find a vulnerability, please report it privately before public disclosure: use GitHub private vulnerability reporting (Security tab) if it is enabled, or email the address in `site.json`. Do not post vulnerability details in a public issue. Use only test data, never real personal data or production secrets, and only test systems you are allowed to test.

## Use at your own risk

Every app is provided as-is, without warranty of any kind. It is your own decision and responsibility to judge whether an app is safe and suitable for your situation, your organisation's rules, and the data you put into it. Review the source, test with non-sensitive data, keep backups, and do not rely on a single app as the only safeguard for confidential information.

## Security notice: old Zwart lakken PDFs

Older versions of **Zwart lakken** could redact PDFs, but that export turned out not to be safe: the original text could remain in an unreferenced content stream and be recovered from the exported PDF. If you have a PDF that was redacted with an older version, **delete it and do not share it**; treat it as unredacted. Delete any old downloaded copy of `zwart-lakken.html` and download the current version, which no longer processes PDF or Word files.

## Setup

```bash
npm install
```

Use Node 24 with npm 11 or newer. `.npmrc` sets `min-release-age=30`, so `npm install` only resolves package versions published at least 30 days ago; older npm ignores that setting.

Set the store name and public URL in `site.json` before you publish. Every footer names the store and links it to `url`; the footer then names the Pilot Informatie Autonomie and, when `github` is set, adds a link to the source code on GitHub. The URL must start with `http://` or `https://`. `github` is an optional `owner/repo` and `email` an optional address. When either is set, the store shows a form for an idea, an improvement, or a bug. GitHub opens a prefilled issue; `email` adds the same report as a prefilled email. Leave both empty to hide the form.

```json
{
  "name": "Appstore voor ambtenaren",
  "url": "https://example.com/",
  "github": "",
  "email": "",
  "pages": [
    { "id": "apps", "label": "Apps", "kind": "apps" },
    {
      "id": "about",
      "label": "Over",
      "heading": "Over deze pagina",
      "paragraphs": ["Eerste alinea.", "Tweede alinea."]
    },
    { "id": "idea", "label": "Idee", "kind": "idea" }
  ]
}
```

`pages` is the tab bar: the order in the array is the order on the page, and each `label` is the text on the tab. The page with `kind: "apps"` is the app list and must come first; `kind: "idea"` is the form for ideas, improvements, and bugs. Every other page is text: a `heading` and one or more `paragraphs`. Add `"digests": true` to a page to append the table of SHA-256 fingerprints that the build generates.

## Commands

```bash
npm run dev
npm run create-app -- <slug> --title "Name" --description "One sentence."
npm run bump -- --patch --all
npm run contributors
npm run build
npm run check-offline
npm run check-package-age
```

`npm run dev` serves the store at http://localhost:5173/. Each app is at `/apps/<slug>/`. The component gallery is at `/style.html`.

`npm run create-app` adds `apps/<slug>/`. The slug matches `[a-z0-9-]+`. `--title` and `--description` are optional.

`npm run bump` raises the version in `apps/<slug>/app.json`. Use `--patch`, `--minor` or `--major`, then `--all` or the slugs. A change in `src/base.css` lands in every built app, so that change needs `--patch --all`.

`npm run contributors` rewrites the contributor table in this file from the `contributors` fields in `apps/*/app.json`. Add `--check` to fail instead of writing, which is what CI does.

`npm run build` writes `dist/` and checks that every page is self-contained. It also writes `dist/apps/<slug>.html.sha256`. The store lists the same SHA-256. Check a download with:

```bash
shasum -a 256 -c add.html.sha256
```

Run that from the folder that contains the HTML file.

`npm run build` also scans the source and every built page for network APIs and external resource references, and checks that the content policy in each page blocks all connections (only the store may read its own files). `npm run check-offline` goes further: it opens every built page in headless Chrome and fails if anything tries to fetch, connect, open a window or navigate away. The browser runs with name resolution disabled and an empty local proxy as a trap, a script in the page watches `fetch`, `XMLHttpRequest`, `WebSocket`, workers and WebRTC, and a canary request proves the content policy really blocks traffic. Chrome's own background requests (network time, component updater, search preconnect) are neutralised by the same blocking proxy and ignored unless the page itself touched that host. A deliberately leaky test page runs first so the check cannot silently pass. CI runs it on every pull request. Set `CHROME_BIN` if Chrome or Chromium is not on your `PATH` under one of its usual names.

`npm run check-package-age` guards dependency updates. `.npmrc` lets npm 11 filter new versions to a minimum age of 30 days while resolving, but `npm ci` installs exactly what `package-lock.json` pins. The check compares the lockfile with a git revision (default `HEAD`; CI passes `--base FETCH_HEAD` after fetching `main`) and asks the npm registry for the publish date of every added or updated package, failing when one is younger than 30 days. Use `--all` to check every package in the lockfile, or `--min-age`, `--registry` and `--base` to change the defaults. CI runs it before `npm ci`.

## Add an app

Put the app in `apps/<slug>/`. The folder name is the download filename. `app.json` needs a `title`, a `description`, and a `tags` array. `version` is optional.

`bootstrap` wraps every app in the same page: title, description, a Help & voorbeelden button when you pass help content, a footer with the store link, and a cog at the bottom right with the theme switch, the version, the build date and a fingerprint of the code. Put the tool itself in `App.tsx`. Pass how-to and examples as the third argument. The fourth, optional argument lists the keys the app knows, for the overlay that opens with `?`; without it the overlay only names `?` and `Esc`. Shared controls live in `src/base.css` (`panel`, `field`, `button`, `button secondary`, `actions`, `status info`, `status success`, `status warning`, `status error`) and in `src/_components` (`DropZone`, `FileButton`, `Status`, and the download helpers).

Apps can hand a file to a related app with `openInApp(slug, files)` from `src/handoff`. The receiver calls `acceptHandoff((files) => …)`; the files wait until it does. The app opens on its own address and the files go straight over `postMessage`, so nothing is stored and it works from `file://` too. Only when the receiver stays quiet does the sender fall back to IndexedDB with a token in the address bar, and when the browser blocks the window it opens the app in this tab. If neither route works, nothing opens and the sender says so instead of leaving an empty app.

Colours come from the CSS variables in `src/base.css`. Each one has a light and a dark value. `themeBoot` (`vite/themeBoot.ts`) sets `data-theme` on `<html>` before the first paint: the remembered choice, otherwise the system setting. The switch in the cog comes from `ThemeSwitch`, and the choice is stored under `theme` in `localStorage`. Use the variables rather than fixed colours, so an app works in both themes.

The font stack on `:root` in `src/base.css` starts with Rijksoverheid Sans and falls back to the system font (SF, Segoe UI, Ubuntu, Helvetica, Arial). A webfont is never downloaded, so the page only uses Rijksoverheid Sans when the machine already has it installed.

Import anything the app needs, including `.wasm`. The build inlines those imports. A saved file cannot `fetch` other files, and an app must not make any network request at all: no `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `sendBeacon`, service workers, external URLs or remote assets. The build and `npm run check-offline` fail when an app tries.

Do not leave data in IndexedDB after the app closes. Presentatie keeps images in memory only and clears the old `presentatie` database when it opens and when the tab closes; the shared hand-off cache in `src/handoff.ts` clears leftover files on startup and `pagehide`, keeping only a transfer that is still in progress until it is picked up or its 10-minute TTL passes. Small preferences, checklists and drafts may stay in `localStorage`.

Agents working in this repo should follow `AGENTS.md`.

## Publish

Upload the contents of `dist/`. `index.html` is the store. `apps/<slug>.html` is an app. The download buttons and the download dialog are temporarily removed from the store, so people use the apps from the store page for now. `store.zip` (the index plus every app and its SHA-256 file) is still built, but publishing it as a GitHub Release is temporarily commented out in `release.yml` and the store page does not link to it. No server routes are required. Each app still cannot read anything else.

### Deploy

`.github/workflows/deploy.yml` builds on every push to `main` and copies `dist/` to `/root/ava` on the server that serves the store at <https://ava.pilotinformatieautonomie.nl/>. The build checks that every page is self-contained before anything is copied, so a broken page never replaces a working one. The folder name is fixed in the workflow rather than read from a secret. The workflow needs three repository secrets:

| Secret | What it is |
| --- | --- |
| `SSH_PRIVATE_KEY` | the private key that may log in to the server |
| `DEPLOY_USER` | the user to log in as, for example `root` |
| `DEPLOY_HOST` | the host name or address of the server |

Every link in the store is relative (`./apps/<slug>.html`), so the files can sit in any folder. The subdomain is served at its root, so `index.html` answers on `/` and nothing needs rewriting.

The copy uses `--delete`, so the served folder holds exactly what `dist/` holds: an app that is removed from the repository also disappears from the site. Keep nothing else in that folder.

The last step asks the public URL for its status and prints a warning when it is not `200`. That catches a folder Caddy does not serve, or DNS that does not point at the server yet. Set the repository variable `PUBLIC_URL` to check another address.

### Branches

`main` is the line that ships. Work happens on a branch, and a branch reaches `main` only through a pull request, so what is live is always something that merged.

1. Branch off `main`: `git switch -c <naam>`.
2. Commit and push the branch. `Check pull request` runs `npm run build`, the same command the deploy runs, and `npm run check-offline`.
3. Open a pull request against `main`. The check must be green.
4. Merge the pull request. `Deploy to production` then copies `dist/` to the server.
5. Tag on `main` when you want a release: `git switch main && git pull && git tag v1.0.0 && git push origin v1.0.0`.

The three workflows have one job each, so nothing builds twice:

| Workflow | Runs on | Does |
| --- | --- | --- |
| `ci.yml` | a pull request | checks package age, builds, checks offline traffic, the check to pass before merging |
| `deploy.yml` | a push to `main` | refuses a commit that no merged pull request carries, then builds and copies `dist/` to the server |
| `release.yml` | a tag `v*` | refuses the tag unless its commit is on `main`; publishing `dist/store.zip` is temporarily commented out |

`deploy.yml` and `release.yml` also check that they start from `main`. A manual run of the deploy on a work branch does nothing, and a tag on a work branch fails its check, so neither can put something live that did not come through `main`.

### Main only receives merges

`main` is the line that ships, and it should only grow through pull requests. What enforces that depends on the repository plan:

- **On GitHub Pro, Team, or a public repository:** turn on branch protection for `main`. It blocks a direct push before it happens. `Enforce admins` keeps it true for you as well. Leave the approval count at `0` while you work alone, otherwise you cannot merge your own pull request.
- **Now (private repository on the free plan):** protection is unavailable, so `deploy.yml` refuses to publish a commit that no merged pull request carries. A direct push to `main` still lands in the repository, but the deploy stops before rsync, so the live site does not change.

Either way, `ci.yml` is what tells you a branch builds before you merge it. Until protection is on, that check is advice rather than a gate; the deploy still runs the same build, so a broken build never goes live.

### Protect main

Once the repository has branch protection, set it with:

```bash
gh api -X PUT repos/jplattel/appstore-voor-ambtenaren/branches/main/protection \
  --input - <<'JSON'
{
  "required_status_checks": {
    "strict": true,
    "contexts": ["Check pull request / build"]
  },
  "enforce_admins": true,
  "required_pull_request_reviews": {
    "dismiss_stale_reviews": true,
    "required_approving_review_count": 0
  },
  "restrictions": null,
  "allow_force_pushes": false,
  "allow_deletions": false
}
JSON
```

Or tick the same boxes in Settings → Branches → `main`. `required_approving_review_count` is `0` so you can merge your own pull request; raise it when someone else works on the repository. If the API answers `Upgrade to GitHub Pro or make this repository public`, the plan does not include protection yet; the deploy check above is then the backstop.


## Contributors

The people who built or improved an app, with the app they worked on. The list comes from the `contributors` field in `apps/<slug>/app.json`: the same names appear in the cog of that app and in the Bijdragers tab of the store. `npm run contributors` rewrites the table below; CI fails when it is out of date.

<!-- contributors:start -->

- **EAI**: [Zwart lakken](apps/zwart-lakken/)
- **Erno Mijland**: [Timers](apps/timers/)
- **Joost Plattel**: [Achtergrond verwijderen](apps/remove-background/), [Afbeelding bewerken](apps/edit-image/), [Afbeeldingen extraheren](apps/extract-images/), [Afbeeldingen omzetten](apps/convert-images/), [Afbeeldingen verkleinen](apps/resize-images/), [Bestanden hernoemen](apps/file-renamer/), [Bingokaart](apps/bingokaart/), [CSV bekijken](apps/view-csv/), [Documenten omzetten](apps/convert-documents/), [Dubbele bestanden](apps/dubbele-bestanden/), [Gegevens verbergen](apps/verberg-gegevens/), [Grafieken uit Excel](apps/grafieken-uit-excel/), [Handtekening maken](apps/handtekening/), [Leren typen](apps/leren-typen/), [Mappen inspecteren](apps/file-browser/), [Markdown bewerken](apps/markdown/), [Mbox naar Markdown](apps/mbox-naar-markdown/), [Mbox-statistieken](apps/mbox-statistieken/), [Metadata van foto's](apps/foto-metadata/), [Nummers controleren](apps/check-numbers/), [PDF als concept](apps/pdf-concept/), [PDF bewerken](apps/edit-pdf/), [PDF naar afbeeldingen](apps/pdf-naar-afbeelding/), [PDF tekenen](apps/pdf-tekenen/), [PDF verkleinen](apps/pdf-verkleinen/), [Presentatie maken](apps/presentatie/), [QR-code maken](apps/qr-code/), [Sneltoetsen](apps/sneltoetsen/), [Tekst vervangen](apps/koppelingen-herstellen/), [Teksten vergelijken](apps/compare-texts/), [Tekstniveau checken](apps/tekst-niveau-checken/), [Zwart lakken](apps/zwart-lakken/)

<!-- contributors:end -->
