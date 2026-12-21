# Adverts in Need for Kassie

The game has about 2,300 places for adverts:
- roadside billboards (1,536);
- wall posters (672);
- taxi-rank banners (62);
- the panels of every bus shelter;
- the billboards that fall in a chase, and the smashable ad boards.

Each place shows a paid advert when there is one, and otherwise one of the game's own invented ads. There are
two sources of paid adverts. An ad network comes first; direct sponsors are the fallback.

## 1. Anzu, through Playgama (the ad network)

Anzu sells in-game advertising space to brands and pays the game per view. Playgama offers it to web and
JavaScript games as "Intrinsic ads (beta)". Its JavaScript SDK hands the game each advert as a picture. The game
draws it on its own billboards and tells Anzu how well it is seen (angle, share of the screen, share in sight).
`public/adnetwork.js` does this, and `public/adslots.js` puts the pictures on the boards.

### What to do

1. Register at https://developer.playgama.com. Contact Playgama support and choose "Intrinsic ads monetization
   (beta)". They ask for links to the published game. The GitHub page
   (https://github.com/s-b-repo/need-for-kassie) and its releases are the published game.
2. Be open about the content. Playgama's content rules forbid realistic violence, erotic references and content
   that promotes crime, and this game is an 18+ crime game. Approval is not certain. Ask before you build on it.
3. Once approved, take the app key from https://dashboard.anzu.io and the "intrinsic-ads-js-sdk" files from
   Playgama.
4. Copy the SDK's contents into `public/vendor/anzu/`, so that `public/vendor/anzu/core/SDKLoader.js` exists.
   Then create `public/vendor/anzu/anzu.json`:
   ```json
   { "appKey": "your-app-key", "video": false, "logLevel": 3 }
   ```
   Optional fields:
   - `"wide"` and `"tall"`: lists of channel names, if Anzu's dashboard wants particular ones. The defaults are
     `kassie_wide_1` to `kassie_wide_8` and `kassie_tall_1` to `kassie_tall_8`.
   - `"scripts"`: the SDK's script files, in order, if a later SDK changes them.

   The folder is in `.gitignore`: it is Anzu's code and your account's key. Before a release ships with it, check
   with Playgama that the SDK may be shipped.
5. Tell the dev-tools session it is installed. It reads the SDK for the hosts it contacts, and the Gauteng
   session adds them to the game's Content-Security-Policy in `play.mjs`. Until then the browser blocks the SDK
   and the boards show the game's own ads.

### What players see

After the age question, a player is asked once whether to allow Anzu adverts (the text is `CONSENT` in
`public/adnetwork.js`). Only a yes loads the SDK. A no means Anzu is never contacted. The choice can be changed
in the pause menu.

Anzu decides what it pays and counts its own views. The game never sends Anzu's views to the sponsor
report below.

## 2. Direct sponsors (the fallback)

A business can also book places directly:

```sh
KASSIE_SITE=/path/to/the/website node tools/sponsor.mjs add acme-winter --advertiser "Acme Tyres" \
  --image acme-1024x512.webp --tall acme-512x768.webp --start 2027-01-01 --end 2027-03-31
```

This writes `need-for-kassie/ads/sponsors.json` and the pictures into the website's folder. Deploying the site
puts them live, and every player's game picks them up within about 15 minutes.
- Pictures are WebP: 2:1 for the wide places, and 2:3 for bus shelters and wall posters.
- `tools/sponsor.mjs list`, `stop` and `remove` manage the bookings.
- Sponsors' adverts take the atlas cells first, and Anzu's fill the rest.

Views are counted by the IAB in-game rule: at least 1 s on screen, at least 1.5 % of the screen, at least half
in sight, and at most 55° off-axis. Players can pause or resume sponsor view reporting and check their run's
counted views under **Adverts** in the pause menu (`kassie-ads-report` in localStorage). The counts go to a small Cloudflare Worker on cybersec.org.za
(`tools/ads-worker/`, not deployed yet; see its README). `tools/sponsor.mjs report --rates rates.json` turns
them into amounts to invoice at an agreed price per thousand views.

## Content

Brand adverts appear in an 18+ game with crime, drugs and nightlife. Advertisers and networks should know that
before they book. The game's own invented ads follow its house rules: no real brands, punching up, never down.
