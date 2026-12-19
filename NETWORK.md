# Online play without a server

Need for Kassie can put players into shared worlds with no game server. Players find each other on
the public BitTorrent DHT and then talk directly over encrypted UDP. Where two players cannot reach
each other, a third player carries their sealed packets. The code is in `net/` (Node), with the
anti-cheat referee in `public/anticheat.js` and the tests in `tests/net.test.mjs`.

Going online is opt-in. Joining publishes this machine's public IP address on the DHT, as any
BitTorrent client does. The bridge refuses to start until the page sends `consent: true`.

## How a player joins a world

1. **DNS.** The bootstrap routers (`router.bittorrent.com`, `dht.transmissionbt.com`,
   `router.utorrent.com`) are looked up over HTTPS at Cloudflare, Google and Quad9. An address is used
   only if two resolvers return it. Nothing is asked of the local resolver. (`net/doh.mjs`; Quad9 takes
   the RFC 8484 wire format over HTTP/2.)
2. **DHT.** The player joins the Mainline DHT (BEP 5). Nodes saved from the last session
   (`~/.config/need-for-kassie/dht-nodes.json`) speed this up. The player then looks up the lobby key
   `sha1('nfk-mesh-1|<compat>|lobby')`. `compat` is the protocol, the game version and the map-pack
   stamp, so only identical builds meet. (`net/dht.mjs`)
3. **Handshakes.** It opens encrypted sessions with up to 12 of the players found. (`net/session.mjs`)
4. **Records.** Each player sends its own signed record: its addresses, its world, how full that world
   is, and whether it relays. Players then exchange more records, BitTorrent style; a record is signed by
   its subject, so whoever passes it on cannot change it. (`net/records.mjs`)
5. **A random world nearby.** The player pings the players it reached and joins one of the open worlds
   at random among those whose member answers quickly (within 120 ms, or 1.5 times the fastest), so
   players meet anyone, not always the same crowd. A world holds 70 players. If no world has room, it
   starts one and announces it.
6. **Introductions.** The member it joined through vouches for it to the others. It then reaches each
   of them directly, or by an introduction in which both sides send at once to open their routers, or
   through a relay. (`net/mesh.mjs`)

## Layers of protection

| Layer | What it stops |
| --- | --- |
| DoH quorum (2 of 3 resolvers) | A poisoned DNS answer steering the player into an attacker's swarm |
| Strict bencode, reply matching, per-IP rate limits, no private addresses from strangers (DHT) | Malformed packets, spoofed replies, floods, being used to scan the player's LAN |
| Ed25519 identities with proof of work (18 bits), a fresh one each time the player goes online | Cheap fake players (Sybils); linking a player's addresses from one session to the next |
| Signed records, newer sequence wins, freshness limits | Forged or replayed player information |
| Hybrid X25519 + ML-KEM-768 handshake, mutual signatures, pinned peer id | Eavesdropping (including later by quantum computers), impersonation, man-in-the-middle |
| ChaCha20-Poly1305 frames, 1024-frame replay window, keys per direction | Tampering, replay, reflection |
| Strict message shapes, 40 KB message cap (a welcome carries up to 70 records of about 400 bytes), sealed fragments with bounded reassembly | Parser abuse, memory exhaustion |
| Per-session incoming limits (states 30 a second, other messages 10); a welcome or full only from the member asked; one 'you' address vote per peer | Floods, a stranger answering a join, address poisoning |
| Half-open handshakes expire after 5 s, strangers' half-open answers are capped at 32, all HELLOs share one budget (40 a second), a peer holds at most 4 links, and eviction never removes a world member | Slot exhaustion by strangers |
| Both sides dialling at once: the larger id answers, the smaller keeps its own dial | Crossed sessions after a hole punch |
| Introductions only between world members; a punch dials only the address the introducing member sees, for a player we are reaching or expect, at most once per 10 s per address and 2 a second overall | Using players as UDP reflectors against other addresses |
| DHT store: at most 16 entries per announcing address, 2,000 info-hashes | Filling a player's memory through the DHT |
| Anti-cheat referee on every car, kicks, 30-minute bans, member reports (current members only, for 10 minutes) | Speed, teleport, clock (speed-hack) and acceleration cheats |
| Relays see only sealed packets and are rate-limited per pair | A relay reading, forging or flooding traffic |

The bridge, not the page, stamps the sequence number and time on the player's own states. It also
strips unknown fields, keeps only the model's own build parts, and refuses builds the game would not
allow. A state the 20-a-second limit skips passes its shots on to the next one.

## Seventy players

- **Paced sends.** Sending every state to all 69 others would be about 1,400 packets a second.
  `mesh.send()` sends at full rate to members within 600 m of the car, every 200 ms to those within
  2.5 km, and once a second to the rest. A member whose position is not known yet counts as near, and a
  state carrying shots or a dance-off invite goes out at once to whom it concerns.
- **Staying alive.** Each player sends a fresh signed record to its sessions every 4 minutes, because
  records expire after 10. A member nobody has heard from for 90 s has left, with or without a `bye`.
- **Rebuilds.** Another player's car is rebuilt at most once every 3 s (`public/meshcars.js`), however
  often its build changes.
- **Shots.** Another player's traced shots are limited to 5 a second, 8 at once (`public/netplay.js`).

## Anti-cheat

Every player referees every other player's car from the states it receives (`public/anticheat.js`):
- The checks: claimed speed over the build's top speed; real ground covered over the last 2 s of the
  referee's own clock (a car that claims a legal speed and moves faster); a move longer than its speed
  allows; impossible acceleration and climbing; and the sender's clock gaining on the referee's.
- The clock check uses the smallest gap ever seen between the sender's timestamps and the arrival
  times. Delay cannot lower that minimum, so a relay holding packets back and letting them go late gets
  an honest player one strike at most.
- A reset (`recover`, sent when the car jumps more than 60 m in a frame) may move the car, but only
  once every 4 s, and further than 400 m only once a minute.
- States closer together than 25 ms of the sender's time are dropped unrefereed: a flood earns
  nothing.
- Each odd frame adds a weighted strike, and strikes fade with time. A crash or a lag spike is
  forgiven; a pattern is not.
- At 14 points the cheater is kicked and banned for 30 minutes, and the other members are told.
- When at least half the members report the same player, every member removes it.
- Race results stand on a two-thirds vote of the members who report. A finishing time shorter than
  the course allows at top speed is struck out.

The referee catches what physics rules out. It cannot catch a skilled player with a slightly better
car, or a group of colluding cheaters who make up most of a world.

## Using it from the game

`net/bridge.mjs` gives play.mjs a `MeshPeer` with the same shape as `Peer` (peer.mjs). Its header
lists the page's messages: `mesh-join` (needs `consent: true`), `mesh-state`, `mesh-leave` and
`mesh-status` in; `mesh-world`, `mesh-car`, `mesh-join`, `mesh-leave`, `mesh-kicked` and `mesh-error`
out.

In the game, U in free roam goes online or offline without leaving the drive (`public/netplay.js`,
with game.js's `online` hook: `send`, `on`, `off`, `active`, `toggle()`). The first time, game.js asks
for consent over the running world; "Not now" and × close only the question.

## Files on the player's machine

| File | What |
| --- | --- |
| `~/.config/need-for-kassie/dht-nodes.json` | Up to 64 public DHT node addresses from the last session (mode 0600) |

The player's key is made fresh, in memory, each time they go online (about a second of proof of work),
and never saved. Builds before 2026-12-19 kept one in `mesh-identity.json` there; it is no longer read.

## Testing

`node --test tests/net.test.mjs` runs everything on 127.0.0.1:
- a private DHT swarm stands in for the public one;
- fake resolvers (one of them lying) stand in for DoH;
- a packet filter blocks the direct route between two players, so that they must use a relay;
- a cheater who teleports gets kicked;
- two players dialling each other at once end with one session;
- a punch from a stranger, about a player nobody vouched for, or naming a record's own addresses dials
  nothing.

It takes about 20 seconds and touches no outside network.

## Limits

- IPv4 only for now.
- Players behind symmetric NATs on both ends need a relay. Relays exist only where some player has
  opted in to relaying and has a reachable address.
- The DHT is public: anyone can see that an address is looking up or announcing the lobby key.
