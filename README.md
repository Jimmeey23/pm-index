# Physique 57 · Ad Lead Attribution

A standalone web app that traces every unique sign-up from the Physique 57 sign-up pages to the Meta ad or Google click that brought it, checks it against Momence, and follows it to trials, qualified purchases and revenue. The front end is built with Vite. A small Node server (Express) serves the page and fetches the data.

## Run it

```bash
npm install
cp .env.example .env      # then fill in DATABASE_URL
npm run dev               # http://localhost:5173, with hot reload
```

Production:

```bash
npm run build
npm start                 # serves dist/ and the data routes on PORT (default 5173)
```

Node 18.18 or newer is needed.

## Where the data comes from

| Data | Source | How it is fetched |
| --- | --- | --- |
| Sign-ups, Momence leads, stages, visits and sales | Supabase Postgres (project trxouqmmpqzszonlvfhp) | `GET /api/leads` runs `server/leads.sql` with `DATABASE_URL`, cached for `CACHE_SECONDS` |
| Meta spend, impressions and clicks per ad | Google Sheet "Meta Leads", tab "Creative Performance v2" | `GET /api/sheets/meta-creative`, public CSV export |
| Qualified sales (reference) | Google Sheet "Qualified Sales" | `GET /api/sheets/qualified-sales`, public CSV export |
| Google Ads catalogue, click ids, Meta ad catalogue, creative images and video frames | Bundled with the app (`public/legacy`, `public/thumbs`, `public/frames`), as pulled on 14 Dec 2026 | Static files |

The page refreshes the live data every 2 minutes and has a Refresh button.

- **Sheets** must be shared as "Anyone with the link can view", or the server can't read them. If a sheet can't be read, the page keeps working with the spend figures it shipped with and says so.
- **Database:** Supabase tables are not sheets, so they need `DATABASE_URL`. Use the connection string from Supabase, Project settings, Database, "Session pooler". It stays on the server and never reaches the browser. Without it, the page shows the bundled snapshot from 14 Dec 2026.

## How the numbers are counted

- **Lead:** one per person. Submissions are matched by phone number, then email, and the first submission decides the ad and the date.
- **Trial:** the first checked-in Momence class on or after the sign-up day.
- **Conversion:** the first qualified Momence sale on or after signing up and by the period's last day. A qualified sale has a succeeded payment and a value above zero, and isn't retail, money credits, 2 for 1, intro or complimentary.
- **Momence match:** each lead is looked up among Momence customer leads. The website sources are 8082 for Mumbai and 11615 for Bengaluru. The lead's Momence stage comes from its Momence lead.
- **Spend:** Meta spend is spread over the days each ad ran. Google spend follows each campaign's daily cost.

## Project layout

```
index.html            page shell
src/main.js           styles, export libraries (loaded on first export), downloads, live data and sheet fetching
src/styles.css        design system (Inter, light and dark themes)
public/legacy/        dashboard logic (app.js), interface layer (ui.js) and bundled data
public/thumbs, frames creative images and video frames
server/index.js       Express server: static files, /api/leads, /api/sheets/:name
server/leads.sql      the attribution query
```

## Shortcuts

| Key | Action |
| --- | --- |
| Ctrl K or Cmd K | Search and commands |
| / | Search ads |
| T | Light or dark theme |
| D | Table density |
| R | Generate a report |
| F | Filters |
