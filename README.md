# LaunchGood GivingTuesday Live Tracker

A single-page dashboard that follows the GivingTuesday leaderboards for
**Help Establish Al-Ummah Mosque in Frankfurt** (LaunchGood campaign `467477`).
It works on desktop and mobile.

## What it shows

One focused screen:

- **Main goal: #1 in Most supporters** (change with `?focus=mosque` or `?focus=raised`). A big panel shows how many more supporters you need to reach #1, or your lead if you're already #1. Below it, a **climb tree** runs from #1 down to you, with the supporters needed at each step, followed by the two campaigns chasing you and how far behind they are.
- **Time left**: a big countdown and a time-used bar. It turns red in the last hour.
- **What to do now**: the best move (the most extra prize money for the least effort), plus a warning when a prize position is at risk.
- **One card per category** (Mosque contest, Most raised, Most supporters), each with:
  - ▲ your **closest competitor ahead** and exactly how much you need to pass them
  - **your rank, total and current prize**
  - ▼ your **closest competitor behind**, your lead, and how much prize money is at stake
- The best chance is highlighted in green and the next chance in orange. A card flashes when its numbers change.

## Run it

```bash
npm start        # http://localhost:5173
npm test         # unit tests for the ranking / gap calculations
```

## Deploy (free) – GitHub Pages

Data is fetched live by each visitor's browser, so a free static host gives
full real-time updates with no server costs. From this folder:

```bash
git init -b main && git add -A && git commit -m "Live tracker"
gh repo create launchgood-tracker --public --source . --push
gh api -X POST repos/{owner}/launchgood-tracker/pages -f "source[branch]=main" -f "source[path]=/"
```

The site goes live at `https://<your-github-user>.github.io/launchgood-tracker/`
within about a minute. Firebase Hosting (`firebase deploy --only hosting`),
Netlify and Cloudflare Pages work the same way, because it's just static files.

## How the data works

The browser reads LaunchGood's public, CORS-enabled Server-Sent Events streams:

| Category        | Competition | Endpoint                                              |
| --------------- | ----------- | ----------------------------------------------------- |
| Mosque contest  | 912         | `/v4/competitions/912/ranked-stats/funds-raised`      |
| Most raised     | 909         | `/v4/competitions/909/ranked-stats/funds-raised`      |
| Most supporters | 909 (est.)  | the Most-raised top 100, re-ranked by supporter count |

Each connection starts with a full, fresh snapshot. The tracker reads that
snapshot, closes the connection and reconnects every 5 seconds (30 seconds when
the tab is hidden). After errors it backs off exponentially. The clock and
countdown update every second.

The API sits behind Cloudflare and blocks server-side requests, so the data has
to be fetched by the visitor's browser. That is why there is no backend.

## Configuration

Edit `src/config.js` or use URL parameters:

| Parameter         | Example          | Purpose                                        |
| ----------------- | ---------------- | ---------------------------------------------- |
| `campaign`        | `?campaign=467477` | Track a different campaign ID                |
| `refresh`         | `?refresh=10`    | Refresh interval in seconds (minimum 2)        |
| `supporters`      | `?supporters=910` | Use the official supporters competition ID once known |

The streams only include campaign IDs. Names in `knownNames` were taken from
the public leaderboard, and any other campaign is shown as `Campaign #ID`.

## Limitations

- "Most supporters" is an estimate until its official competition ID is
  configured. Recurring giving, Creators (this campaign is not entered) and
  Power hours are not tracked.
