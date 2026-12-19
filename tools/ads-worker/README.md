# kassie-ads: counting sponsors' views

A Cloudflare Worker with a D1 database. It counts how often players' games show each sponsor's advert, so the
billboard and poster space can be invoiced per thousand views. Nothing here is deployed yet. Deploying it puts a
service on cybersec.org.za, so do it only with the site owner's go-ahead.

How it fits together:

1. The sponsor list and the advert pictures are static files on the website:
   `cybersec.org.za/need-for-kassie/ads/sponsors.json` and `<id>.webp`. Edit them with `node tools/sponsor.mjs`
   and publish them with the site's usual deploy. Until the list is online the game shows only its own invented
   ads, and earns nothing.
2. Each player's game (`play.mjs`, through `online.mjs`) fetches the list and the pictures. `public/adslots.js`
   counts a view when an advert has been on screen for at least 1 s, covering at least 1.5 % of the screen,
   at least half visible and at most 55° off-axis (the IAB in-game rule). The game sends its counts to
   `play.mjs`, which forwards them to the list's `report` address. A player can switch reporting off with
   localStorage `kassie-ads-report` = `off`.
3. This Worker takes those reports at `POST /need-for-kassie/ads/impressions` and adds them up in D1.
   `GET /need-for-kassie/ads/report.csv` (or `.json`) gives the totals by day and advert, behind a key.
   `tools/sponsor.mjs report` turns them into amounts.

What it credits:
- only adverts in the list on the report's day (between `start` and `end`, with a weight above 0);
- at most 2,000 views per game run and 20,000 per address a day;
- at most one report per run every 10 seconds.

The rest is kept as "refused", by reason, so an invoice can show it. Addresses are stored only as salted
hashes, one salt for the whole database, renewed daily through the day in the hash. These are the players'
own counts, filtered for abuse, not an independent audit. Say so to sponsors.

## Deploy (with the site owner's go-ahead)

You need the Cloudflare account that serves cybersec.org.za. The API token must have Workers Scripts,
Workers Routes and D1 edit rights; the site's existing Pages token may not.

```sh
cd tools/ads-worker
npx wrangler login                     # or export CLOUDFLARE_API_TOKEN=... for this shell only
npx wrangler d1 create kassie-ads      # prints database_id: paste it into wrangler.toml
npx wrangler d1 execute kassie-ads --remote --file=schema.sql
npx wrangler secret put ADS_KEY        # the report key: a long random string, kept in your password manager
npx wrangler secret put SALT           # another long random string; never change it mid-month
npx wrangler deploy
```

Check it:

```sh
# a well-formed report for an advert that is not booked: 204, counted as refused (unknown)
curl -i -X POST https://cybersec.org.za/need-for-kassie/ads/impressions \
  -H 'Content-Type: application/json' \
  --data "{\"v\":1,\"game\":\"need-for-kassie\",\"version\":\"0.4.0\",\"session\":\"test-$(date +%s)\",\"day\":\"$(date -u +%F)\",\"counts\":{\"nobody\":{\"views\":1,\"seconds\":1}}}"
# the report: 401 without the key, 200 with it
curl -i https://cybersec.org.za/need-for-kassie/ads/report.csv
KASSIE_ADS_KEY=... node ../sponsor.mjs report
```

The Worker's routes cover only `impressions` and `report*`. Everything else, `sponsors.json` and the pictures
included, stays on Cloudflare Pages. A Worker route takes precedence over Pages on the same zone, but check the
first curl reaches the Worker: it answers 204 or 400, never the site's 404 page.

## Costs

D1's free plan allows 100,000 rows written a day. A game reports every 30 seconds while adverts are being seen
(`public/adslots.js` `flushIn`), and each report writes two rows plus one per advert seen, so about 500 rows an
hour of play: the free plan covers roughly 200 hours of play a day. Past that, move to the Workers paid plan
(about US$5 a month, which includes 50 million D1 rows written a month), or report less often. Check
Cloudflare's current prices before relying on these figures.

## Where this fits

The game's adverts come first from Anzu, an ad network (`public/adnetwork.js`), which counts and pays for its own
views. This Worker is for direct sponsors only. `ADVERTISING.md` at the top of the game folder explains both.

## Files

- `src/index.js`: the Worker (`makeWorker()` for tests).
- `src/core.js`: checks, caps and CSV, without Cloudflare.
- `schema.sql`: the D1 tables.
- `wrangler.toml`: routes, the D1 binding and the sponsors list's address.
- Tests: `tests/adsworker.test.mjs` runs the Worker against D1's SQL in `node:sqlite`.
