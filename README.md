# Coach App

A web app for a coach and their clients. This first version has sign-in by invite, a client list and an exercise library with YouTube videos.

## Run it

```sh
npm install
npm run dev
```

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
- `supabase/functions/video-info`: asks YouTube for titles and checks that videos still play
- `src/lib`: data, search and YouTube links
- `src/pages`: the screens
- `src/tokens.css`: colors, spacing and sizes of the Stack design system

## Good to know

- Invite links work once, for 14 days. Only a hash of the link is stored.
- YouTube asks apps to refresh titles within 30 days, so the app checks older ones when a coach opens the library.
- The starter exercises come from [free-exercise-db](https://github.com/yuhonas/free-exercise-db), which is in the public domain.
