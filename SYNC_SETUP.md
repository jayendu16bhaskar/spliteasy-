# Cloud sync setup (about 5 minutes, free)

1. Sign up at https://supabase.com (free plan) → **New project** (any name/region near you, set a database password and save it).
2. Open **SQL Editor → New query**, paste everything from `SUPABASE_SETUP.sql`, click **Run**. It should say "Success".
3. Open **Project Settings → API** and copy: **Project URL** and the **anon / publishable key**.
4. In SplitEasy → **Settings → Cloud sync → Set up sync**: paste URL + key, tap **Generate** for the space code, **Connect & sync**.
5. **Invite friends** → send the link. They open it, tap Join, and pick (or add) their name. Done.

Notes
- The space code is the shared password: only people who have it can read/write your data. Don't post the invite link publicly.
- Everyone in a space sees all its groups. For fully separate circles, use a different space code (Settings → Cloud sync → Disconnect, then set up with a new code).
- Works offline: changes are queued and sync when back online. Updates appear on other phones within ~5 seconds.
- Free Supabase projects pause after 7 days of no use; open the dashboard and click "Restore" if that ever happens. Data is kept.
- Still export a backup now and then (Settings → Export backup).
