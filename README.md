# LaunchGood GivingTuesday Live Tracker

A single-page dashboard that follows the GivingTuesday leaderboards for
**Help Establish Al-Ummah Mosque in Frankfurt** (LaunchGood campaign `467477`).
It works on desktop and mobile.

## What it shows

Three tabs: **📡 Live**, **🧠 Strategy**, **🔒 Log** (links: `#live`, `#strategy`, `#log`).

### 📡 Live

- **Main goal: #1 in Most supporters** (change with `?focus=mosque` or `?focus=raised`). A big panel shows how many more supporters you need to reach #1, or your lead if you're already #1. Below it, a **climb tree** runs from #1 down to you, with the supporters needed at each step, followed by the two campaigns chasing you and how far behind they are.
- **Amount raised** next to every supporter count, written like LaunchGood's leaderboard (`$13,929.20 USD`), so you can compare with the site.
- **Time left**: a big countdown and a time-used bar. It turns red in the last hour.
- **What to do now**: the best move (the most extra prize money for the least effort), plus a warning when a prize position is at risk.
- **One card per category** (Mosque contest, Most raised, Most supporters), each with:
  - ▲ your **closest competitor ahead** and exactly how much you need to pass them
  - **your rank, total and current prize**
  - ▼ your **closest competitor behind**, your lead, and how much prize money is at stake
- The best chance is highlighted in green and the next chance in orange. A card flashes when its numbers change.
- **Sound alerts**: a rising, happy melody when your rank improves in any category, and a low falling warning when it drops, plus a banner and a title flash. A change must show up in two consecutive updates before it counts, so one-off data glitches never trigger a false alarm. Use **🔔 Sound** to mute, and **▲ test / ▼ test** to preview. Browsers only allow sound after your first click or tap on the page.

### 🧠 Strategy

A Monte-Carlo model simulates 4,000 possible finishes for you and the top 8 rivals (each campaign's pace is uncertain, and all share a common time-of-day factor), then shows:

- **Win vs loss probability** (ring and bar), top-3 chance, expected prize.
- **Where you will probably finish**: probability of each final rank with its prize.
- **Projected supporters** until the end: median and 80% range for you and the closest rival.
- **Effort → win probability** curve: how much each extra supporter helps, with "+N for 80%" and quick what-ifs (+10, +25, +50, +100).
- **Who can beat you**: each rival's chance to finish ahead, their pace and likely final count.
- **Pace needed** (supporters/hour) versus yours and the rival's, and a countdown to LaunchGood's next Power Hour.
- **Lead over the best rival** for the last 6 hours (history is kept on this device).
- A **game plan** with the numbers filled in.
- **Donor locations & time zones** (below the simulation): for each supporter's country it shows the local clock right now (night, morning, afternoon or evening), the hours until that country's evening, your share versus a rival's share, and the biggest opportunities, which weigh the gap by how good the local time is to ask. Recommendations cover who is asleep now, untapped countries that are awake, the rival who has the most supporters in their evening, and when your own donors usually give.
- **Per-campaign donor lists** with a **Compare your donors with** picker: choose one rival (or all rivals pooled) to compare country by country, and see that campaign's latest donors with the donor's local time when they gave.

**Collecting donor lists.** LaunchGood has no public donor API, but every campaign page embeds its 20 most recent supporters with location (`City, N/A, Country`), currency, amount and time. Drag **⭐ Collect donors** from the Strategy tab to your bookmarks bar, open your campaign or a rival's on LaunchGood, and click the bookmark. It sends that page's donors to the tracker in the URL `#hash` (never sent to any server) and adds them to that campaign's list, skipping donations already stored. Click it again later to add newer donors; the list grows each time. Names are never collected, only donation ID, country, currency, amount and time. When a donor has no country, the currency is used (GBP → United Kingdom, SEK → Sweden; EUR → "Eurozone", USD → "USD area").

Lists are saved only in this browser (`localStorage`). You can also add a CSV export (`campaign,country,currency,timestamp,amount`) under **📥 Import a donor export instead**.

Pace estimates are blended from the average since the contest started and the live speed measured while the page is open, so they sharpen after about 30 minutes. Percentages are guidance, not guarantees; see "How these numbers are calculated" on the tab.

### 🔒 Log (password protected)

Shows who visits the tracker: time, approximate location (city / region / country), device, browser, where they came from, and whether they are returning, with top countries and places and a CSV export. Sign in as the user in `src/logconfig.js`. Only a salted PBKDF2 hash of the password is stored in the code, never the password.

**Privacy:** the log stores approximate location, device and browser only, never IP addresses. The location comes from a lookup service (`geoLookupUrl` in `src/logconfig.js`); set it to `''` to use the browser's time zone instead and contact no third party. A notice is shown in the page footer.

**Important – where the log is stored.** A static GitHub Pages site has no database. Until you connect one, each visit is saved **only in the visitor's own browser**, so the Log tab shows just visits made from the device you are using. To collect every visitor in one place:

1. Create a **new, dedicated** Firebase project (free Spark plan) and enable **Firestore** and **Authentication → Email/Password**.
2. In Authentication, add the owner user, for example `mtokons@your-domain.example`, with a strong password of your own choice, and verify the email.
3. Put `visitlog.firestore.rules` into the project (replace `OWNER_EMAIL`) and publish the rules. Only deploy these rules to a project that doesn't host another app.
4. In `src/logconfig.js` set `firebase: { apiKey: '…', projectId: '…', emailDomain: 'your-domain.example' }`, then commit and push.

With that in place anyone can add a visit, only the owner account can read the log, and the login is checked by Firebase on the server instead of in the browser. Without step 4 the password prompt is only a convenience lock, because the data is local to each browser anyway.

**Password tip:** the password is guessable from the username. Choose a longer, unrelated one and replace `salt` and `hash` in `src/logconfig.js` (or use the Firebase login above).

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
- Donor-location analysis only covers the donors you have collected: each
  bookmark click captures the 20 most recent supporters of that campaign, so
  shares are a sample of recent giving, not the full donor base (the tracker
  shows "N of M supporters collected"). Country time zones use each country's
  main zone (e.g. US = New York), so the local hour is approximate for large
  countries. If LaunchGood changes its page format, the bookmark reports that
  no supporter list was found.
