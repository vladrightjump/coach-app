# Coach App

A web app for a coach and their clients. The coach writes workouts for everyone, for a team or for one person. Clients log sets, times and how it felt, and the coach sees the results. Sign-in is by invite, and the exercise library plays YouTube videos.

## Run it

```sh
npm install
npm run dev
```

`npm run practice` starts it with made-up data and without sign-in, for trying changes. It never talks to the real app. Phones on the same Wi-Fi can open the Network address it prints, and a restart brings the first data back. Open `/who` to choose who you are: the coach, a client in a team or a 1:1 client. They share the data, each on a port of their own (5180, 5181 and 5182).

`.env` holds the address and the publishable key of the Supabase project. Both are public by design: row level security in the database decides who can see what. Never put a secret key in this repository.

## Checks

```sh
npm run lint
npm run build
npm test          # search, links and the database rules, in memory
npm run test:e2e  # the whole app in a browser, with a stand-in server
```

Set `CHROMIUM_PATH` to use a browser that is already installed for the last one.

## Where things are

- `supabase/migrations`: tables, access rules and invites
- `supabase/seed/starter_exercises.sql`: the starter list, run once per database, before the first workspace
- `supabase/functions/join`: creates an account for someone with a valid invite link
- `supabase/functions/reset-password`: sets a new password for someone with a valid new password link
- `supabase/functions/notify`: sends notices about messages, team chats, cheers and training days to phones, and removes the files of deleted pictures and videos every hour
- `supabase/functions/video-info`: asks YouTube for titles and checks that videos still play
- `src/lib`: data, search and YouTube links. `workout.ts` reads lines like "back squat 5x5 80%", `outbox.ts` keeps results until there is a connection
- `src/pages`: the screens
- `docs/plans`: what was planned and why
- `src/tokens.css`: colors, spacing and sizes of the Stack design system

## Good to know

- Every push to `main` goes live. `.github/workflows/database.yml` first runs the new files in `supabase/migrations`, and Vercel waits for it. That needs, once, the secrets `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD` and `SUPABASE_PROJECT_ID` in the GitHub environment `database`, and the check `migrate` under Deployment Checks in Vercel. Until both are set up, apply new files by hand before pushing to `main`. Write migrations that the older app can live with, because it stays online until the new one is ready.
- Someone can be in several teams, and sees the parts for everyone, for their teams and for them. Everyone who does the same timed part sees each other's times, unless they hide them. Nothing else is shared.
- A day can be changed for one person. The shared parts of that day are then hidden from them, until the coach goes back to the shared day.
- `join`, `reset-password` and `notify` are deployed without JWT checks (see `supabase/config.toml`), because they check callers by themselves.
- Notices need the `notify` function. It makes its own keys on first use. Reminders run every hour through `pg_cron` and reach people at 8 in the morning where they are.
- Workouts and teams that are deleted are only hidden, so the results in them are kept.
- A coach can give the group a name and an icon for the home screen. The files are in the public storage bucket `phone`, and `vercel.json` serves them from the app's own address, because a phone takes them only from there. For another Supabase project, change the address in `vercel.json`. `npm run dev` doesn't show them, `npm run practice` does.
- Invite links work once, for 14 days. Only a hash of the link is stored.
- YouTube asks apps to refresh titles within 30 days, so the app checks older ones when a coach opens the library.
- The starter exercises come from [free-exercise-db](https://github.com/yuhonas/free-exercise-db), which is in the public domain.
- The Google button shows once Google is switched on in Supabase (Authentication, Sign In / Providers). Anyone can sign in with Google, but only an invite gives access to a group.
- A coach makes a new password link on a client's page. It works once, for a day. If a coach forgot their own password, make a link in the database with `select private.new_password_reset('<workspace id>', '<user id>')` and open `/reset/<token>`.
