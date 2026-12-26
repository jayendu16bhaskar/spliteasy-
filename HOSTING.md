# SplitEasy – hosting & sharing guide

SplitEasy is plain HTML/CSS/JS. No server, no database, no build step, no account.

## Fastest: use it right now
Open `SplitEasy.html` (the single-file version) in Chrome/Safari. Works offline. Data is saved in that browser.

## Get a shareable link (free, ~2 minutes)
**Netlify Drop (easiest):** go to https://app.netlify.com/drop, drag this whole folder onto the page. You get a link like `https://random-name.netlify.app`. Rename it in Site settings.
**GitHub Pages:** create a repo, upload these files, Settings → Pages → Deploy from branch `main` / root. Link: `https://<you>.github.io/<repo>/`.
**Cloudflare Pages / Vercel:** "Upload assets" / import the repo; no build command, output dir `/`.

## Install like an app
Open the https link on your phone → Chrome menu "Install app" / Safari Share → "Add to Home Screen". Works offline after the first load.

## Sharing with friends
Each person's data lives on their own device. To stay in sync:
1. Group → Share → "Send group file" (WhatsApp/Drive/anywhere).
2. Friend opens SplitEasy → Settings → Import file → Merge (new device: pick "who are you").
Newer edits win; deletes propagate. Share the balances as WhatsApp text any time.

## Back up
Settings → Export backup (JSON). Clearing browser data erases the app's data, so back up monthly.

## Customising
Edit the files with any text editor: `core.js` (maths/storage), `views.js` (screens), `forms.js` (forms), `style.css`.
After changing files on a host, bump `CACHE` in `sw.js` (e.g. spliteasy-v2) so installed copies refresh.

## Live sync / cloud save
See `SYNC_SETUP.md` and `SUPABASE_SETUP.sql` (free Supabase project, ~5 min). Then Settings → Cloud sync → Invite friends.

## Import from Splitwise
Settings → Import from Splitwise → choose the CSV(s) from Splitwise "Export as spreadsheet" (one per group). Match names, pick which one is you, Import. Re-importing the same file never duplicates.
