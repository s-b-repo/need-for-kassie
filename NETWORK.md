# Online play and networking

There are two ways to play with other people:

- **[Peer races](#peer-races):** race one friend directly, with an invite.
- **[Online worlds](#online-worlds):** share free roam with up to 70 players, with no game server.

The last section lists [what the game fetches online](#what-the-game-fetches-online) by itself.

## Peer races

### Connect to a friend

1. Run a copy on each computer. Use the same version. Each player sets up their car and chooses **Peer race → Pair drivers**.
2. The host picks the course in the garage, selects a reachable IPv4 address in the pairing panel, then clicks **Host race**. Use the LAN or private VPN address that connects you to the other player.
3. Click **Copy invite**. Send the entire NFK1 invite privately over a trusted authenticated channel. It includes the address and a secret. Share only with your intended opponent. It expires after three minutes or the first successful pairing. Closing the panel cancels hosting.
4. The guest clicks **Join race**, pastes the invite and chooses **Connect & race**. The countdown starts automatically. Keep both race windows active. Focus loss clears held keys. Press the accelerator again after refocusing.
5. Choose **New pairing** after a race for a fresh invite. If disconnected, return to the garage and pair again.

For local testing, open the full launcher URL in two browser windows and host on 127.0.0.1. Only the focused window receives physical keyboard input. For two human players, use two computers.

One computer temporarily listens on a random TCP port on the chosen address. No central matchmaking, relay, port mapping or NAT traversal is provided. Firewalls, isolated Wi-Fi clients and NAT can prevent connections. Try a shared LAN or an already configured private VPN. A loopback invite only works on the same computer. Each player learns the other's network address. Keep the local launcher URL private as well.

### Security

The Node launcher's HTTP and WebSocket interface is loopback-only. Its WebSocket requires the matching origin and a per-launch random capability. This local leg is plaintext. The inter-computer leg uses Node's TLS implementation and OpenSSL. Both ends limit TLS to 1.3, X25519MLKEM768 and TLS_AES_256_GCM_SHA384. The client checks the negotiated group before sending its invite secret. The hybrid group combines X25519 with ML-KEM-768 for post-quantum key establishment. TLS provides authenticated record encryption. See [OpenSSL hybrid groups](https://docs.openssl.org/3.5/man3/SSL_CTX_set1_curves/), [Node TLS options](https://nodejs.org/api/tls.html), [NIST FIPS 203](https://csrc.nist.gov/pubs/fips/203/final) and [TLS 1.3 record protection](https://www.rfc-editor.org/rfc/rfc8446.html#section-5.2).

Each host session makes an ephemeral self-signed P-256 certificate in memory. The client uses the SHA-256 fingerprint in the trusted invite in place of public CA validation. It checks that fingerprint before releasing the random 256-bit bearer secret over TLS. The host authenticates possession of that secret and closes the listener on admission. Anyone with a leaked invite could join first. Anyone able to substitute a whole invite could redirect you. Certificate signatures remain classical. There is no quantum hardware, post-quantum signature, persistent identity, independent security audit, endpoint protection or anti-cheat. Peers report their own movement and finish time. Only race with trusted people.

Drivers simulate locally. The host measures a ping and adjusts the start delay by half a round trip. Each side targets roughly 30 snapshots per second, subject to rendering speed, with TCP_NODELAY and up to 140 ms of position prediction. TLS over TCP may stall during packet loss. Timing and latency have only been tested on loopback. Background tab throttling can disrupt a race.

## Online worlds

Need for Kassie can put players into shared worlds with no game server. Players find each other on
the public BitTorrent DHT and then talk directly over encrypted UDP. Where two players cannot reach
each other, a third player carries their sealed packets. The code is in `net/` (Node), with the
anti-cheat referee in `public/anticheat.js` and the tests in `tests/net.test.mjs`.

Going online is opt-in. Joining publishes this machine's public IP address on the DHT, as any
BitTorrent client does. The bridge refuses to start until the page sends `consent: true`.

### How a player joins a world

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

### Layers of protection

| Layer | What it stops |
| --- | --- |
| DoH quorum (2 of 3 resolvers) | A poisoned DNS answer steering the player into an attacker's swarm |
| Strict bencode, reply matching, per-IP rate limits, no private addresses from strangers, failed-node tracking and peer-ID overwrite guards (DHT) | Malformed packets, spoofed replies, floods, peer-table poisoning, being used to scan the player's LAN |
| Ed25519 identities with proof of work (18 bits), a fresh one each time the player goes online | Cheap fake players (Sybils); linking a player's addresses from one session to the next |
| Signed records, newer sequence wins, freshness limits | Forged or replayed player information |
| Hybrid X25519 + ML-KEM-768 handshake, mutual signatures, pinned peer id | Eavesdropping (including later by quantum computers), impersonation, man-in-the-middle |
| ChaCha20-Poly1305 frames, 1024-frame replay window, keys per direction | Tampering, replay, reflection |
| Strict message shapes, 40 KB message cap (a welcome carries up to 70 records of about 400 bytes), sealed fragments with bounded reassembly, fail-closed depth and prototype-key checks (including arrays) on `mesh-world-event` | Parser abuse, prototype pollution, memory exhaustion |
| Expected peer-ID checks on connect, live-session overwrite guards, room-isolated `joinRandom()` filtering and idempotent `close()` teardown | Session clobbering, cross-room leakage, zombie worlds |
| Optional loopback-only (`127.0.0.1` / `::1`) I2P SAM v3 discovery with streaming oversized-datagram discard and strict signed-record allow-listing (`net/i2p.mjs`) | SAM control-line injection, gameplay-packet smuggling over I2P |
| Per-session incoming limits (states 30 a second, other messages 10); a welcome or full only from the member asked; one 'you' address vote per peer | Floods, a stranger answering a join, address poisoning |
| Half-open handshakes expire after 5 s, strangers' half-open answers are capped at 32, all HELLOs share one budget (40 a second), a peer holds at most 4 links, and eviction never removes a world member | Slot exhaustion by strangers |
| Both sides dialling at once: the larger id answers, the smaller keeps its own dial | Crossed sessions after a hole punch |
| Introductions only between world members; a punch dials only the address the introducing member sees, for a player we are reaching or expect, at most once per 10 s per address and 2 a second overall | Using players as UDP reflectors against other addresses |
| DHT store: at most 16 entries per announcing address, 2,000 info-hashes | Filling a player's memory through the DHT |
| Anti-cheat referee on every car, kicks, 30-minute bans, member reports (current members only, for 10 minutes) | Speed, teleport, clock (speed-hack) and acceleration cheats |
| Relays see only sealed packets and are rate-limited per pair | A relay reading, forging or flooding traffic |

The bridge, not the page, stamps the sequence number and time on the player's own states. It also
strips unknown fields, keeps only the model's own build parts, refuses builds the game would not
allow, and clears held states without advancing the sequence when validation fails. A state the
20-a-second limit skips passes its shots on to the next one.

### Optional I2P SAM v3 discovery

Players who run a local I2P router can supply its loopback SAM v3 port (for example `7656`) in the
online dialog or under **F7** (`net/i2p.mjs`). I2P is strictly opt-in and **discovery-only**: it
exchanges compact signed peer records (`net/records.mjs`) over `127.0.0.1` or `::1` and feeds
verified records into the mesh address book (`net/bridge.mjs`). Gameplay packets (`mesh-car`,
positions, shots, chat, world events and guild payloads) are never sent or accepted over I2P.
Oversized SAM datagrams are discarded in streaming fashion without buffering untrusted bytes as SAM
control lines, and an unreachable SAM bridge degrades cleanly without disturbing regular multiplayer.

### Seventy players

- **Paced sends.** Sending every state to all 69 others would be about 1,400 packets a second.
  `mesh.send()` sends at full rate to members within 600 m of the car, every 200 ms to those within
  2.5 km, and once a second to the rest. A member whose position is not known yet counts as near, and a
  state carrying shots or a dance-off invite goes out at once to whom it concerns.
- **Builds.** A car's build is most of a state. It goes with the first three states to a member, when it changes,
  with a reset, and every 5 s; the other states leave it out. The referee and the page keep the last one.
- **Smoothing.** `public/meshcars.js` places each state at the time it was sent and draws the car 70 ms to 1.3 s
  behind, as little as that line's spacing and jitter allow, on a curve through the states.
- **Reconnecting.** `public/game.js` joins again when a world that had drivers has been empty for 30 s, then waits
  twice as long before each further try.
- **Staying alive.** Each player sends a fresh signed record to its sessions every 4 minutes, because
  records expire after 10. A member nobody has heard from for 90 s has left, with or without a `bye`.
- **Rebuilds.** Another player's car is rebuilt at most once every 3 s (`public/meshcars.js`), however
  often its build changes. If initial build packets are dropped, `meshcars.js` falls back cleanly
  after 40 received packets so the peer is still drawn, and Fair Game nameplate stripes refresh live
  whenever a driver toggles **9**.
- **Shots.** Another player's traced shots are limited to 5 a second, 8 at once (`public/netplay.js`).

### Anti-cheat

Every player referees every other player's car from the states it receives (`public/anticheat.js`):
- The checks: claimed speed over the build's top speed; real ground covered over the last 2 s of the
  referee's own clock (a car that claims a legal speed and moves faster); a move longer than its speed
  allows; impossible acceleration and climbing; and the sender's clock gaining on the referee's.
- The clock check uses the smallest gap ever seen between the sender's timestamps and the arrival
  times. Delay cannot lower that minimum, so a relay holding packets back and letting them go late gets
  an honest player one strike at most.
- A reset (`recover`, sent when the car jumps more than 60 m in a frame) may move the car, but only
  once every 4 s, and further than 400 m only once a minute.
- States with non-increasing timestamps (`dt <= 0`) draw a clock strike and are rejected without
  updating the peer's last position or build, preventing timestamp-replay teleports. States closer
  together than 25 ms of the sender's time are dropped unrefereed: a flood earns nothing.
- Each odd frame adds a weighted strike, and strikes fade with time. A crash or a lag spike is
  forgiven; a pattern is not.
- At 14 points the cheater is kicked and banned for 30 minutes, and the other members are told.
- When at least half the members report the same player, every member removes it.
- Race results stand on a two-thirds vote of the members who report. A finishing time shorter than
  the course allows at top speed is struck out.

The referee catches what physics rules out. It cannot catch a skilled player with a slightly better
car, or a group of colluding cheaters who make up most of a world.

### Using it from the game

`net/bridge.mjs` gives play.mjs a `MeshPeer` with the same shape as `Peer` (peer.mjs). Its header
lists the page's messages: `mesh-join` (needs `consent: true`), `mesh-state`, `mesh-leave` and
`mesh-status` in; `mesh-world`, `mesh-car`, `mesh-join`, `mesh-leave`, `mesh-kicked` and `mesh-error`
out.

In the game, U in free roam goes online or offline without leaving the drive (`public/netplay.js`,
with game.js's `online` hook: `send`, `on`, `off`, `active`, `toggle()`). The first time, game.js asks
for consent over the running world; "Not now" and × close only the question.

### Files on the player's machine

| File | What |
| --- | --- |
| `~/.config/need-for-kassie/dht-nodes.json` | Up to 64 public DHT node addresses from the last session (mode 0600) |

The player's key is made fresh, in memory, each time they go online (about a second of proof of work),
and never saved. Builds before 2026-12-19 kept one in `mesh-identity.json` there; it is no longer read.

### Testing

`node --test tests/net.test.mjs` runs everything on 127.0.0.1:
- a private DHT swarm stands in for the public one;
- fake resolvers (one of them lying) stand in for DoH;
- a packet filter blocks the direct route between two players, so that they must use a relay;
- a cheater who teleports gets kicked;
- two players dialling each other at once end with one session;
- a punch from a stranger, about a player nobody vouched for, or naming a record's own addresses dials
  nothing.

It takes about 20 seconds and touches no outside network.

### Limits

- IPv4 only for now.
- Players behind symmetric NATs on both ends need a relay. Relays exist only where some player has
  opted in to relaying and has a reachable address.
- The DHT is public: anyone can see that an address is looking up or announcing the lobby key.

## What the game fetches online

The page itself talks only to the local launcher (`play.mjs`), and its Content-Security-Policy allows nothing else. The launcher fetches two things and checks them before the page sees them (`online.mjs`). It sends a fixed User-Agent (`need-for-kassie-game`), no cookies and nothing about the player.

- **Version.** At start it reads this project's GitHub releases (`api.github.com/repos/s-b-repo/need-for-kassie/releases`). It compares the highest `vMAJOR.MINOR.PATCH` release with `version` in `package.json`, and the start screen says whether this copy is up to date. The `map-…` releases hold the tile pack and are not versions.
- **Adverts.** The paid billboard adverts come from `https://cybersec.org.za/need-for-kassie/ads/sponsors.json`, in the format described at the top of `public/adslots.js`, with WebP pictures beside it. Limits:
  - at most 8 adverts, 64 KB for the list and 2 MB for each picture;
  - only real WebP pictures, at most 4096 × 2048 by their header, are accepted. An advert may also have a `tall` 2:3 picture, at most 1024 × 1536, for the bus shelter panels and wall posters;
  - the places an advert may book are `billboard`, `board`, `roadside`, `rank`, `shelter` and `wall` (the last two need the tall picture);
  - no redirects are followed.

  If that list can't be fetched, the game uses `public/assets/sponsors.json`; when that is empty, every board keeps the game's own invented adverts.

  View counts (a random id for the run, the day, and views and seconds per advert) are kept in `data/ads`. They are sent on only when the list names an `https://cybersec.org.za/` address for them. A player can stop them being sent with `localStorage['kassie-ads-report'] = 'off'`.

Run `sh run.sh --offline`, or set `KASSIE_OFFLINE=1`, and the game uses no network at all apart from peer races. Online worlds are off with `--offline` too, and otherwise start only after the player agrees.
