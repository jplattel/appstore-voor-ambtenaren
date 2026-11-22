---
name: create-app
description: Creates a new self-contained offline app in apps/<slug> for this static store. Use when the user asks to add an app, create an application, scaffold a tool, or make a new downloadable HTML file.
---

# Create an app

Read [AGENTS.md](../../../AGENTS.md) first. Add one folder. Do not register the app anywhere else.

## Steps

1. Pick a slug matching `[a-z0-9-]+`. It becomes `dist/apps/<slug>.html`.
2. Run `npm run create-app -- <slug> --title "Name" --description "One sentence."` The new `app.json` version is `1.0.0`. When you later change that app, bump the version as `AGENTS.md` describes.
3. Edit `apps/<slug>/App.tsx`. It returns only the tool. The shared shell already shows the title, description, the light/dark switch, and a footer with the store link, the version, and the build date. Pass how-to and examples as the third argument of `bootstrap`; the shell shows them from a Help & voorbeelden button at the top right. Do not put that text on the tool page. Import local modules only. For WASM, `import wasm from './module.wasm'` and `loadModule(wasm)`. Use the classes in `src/base.css` (`panel`, `field`, `button`, `button secondary`, `actions`, `status info`, `status success`, `status warning`, `status error`) instead of adding a new page style. For a theme-specific rule, use `:root[data-theme='dark']`; never `prefers-color-scheme`. For a file drop, a file button, a status line, or a download, import the shared control from `@shared/_components` instead of copying it.
4. Run `npm run build`.
5. Stop when the build prints a check failure, fix that failure, and run the build again.
6. Confirm `dist/index.html` lists the title and description, and `dist/apps/<slug>.html` shows the app when opened.

## Do not

- Call `fetch`, `WebAssembly.instantiateStreaming`, or dynamic `import()`.
- Reference files in `public/` or anything that stays next to the HTML. A download is the HTML file alone.
- Add the content-policy meta tag, a `<base>` tag, or a SHA-256 to the app.
- Skip `bootstrap`, or draw a separate header or footer. Pass `app.json` into `bootstrap`.
