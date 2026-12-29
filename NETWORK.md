# Online play and networking

There are two ways to play with other people:

- **[Peer races](#peer-races):** race one friend directly, with an invite.
- **[Online worlds](#online-worlds):** share free roam with up to 70 players, with no game server.

The last section lists [what the game fetches online](#what-the-game-fetches-online) and [installer download security](#instant-1-command-install--download-security).

## Instant 1-Command Install & Download Security

Install or update Need for Kassie in one command with zero manual Node.js setup:

- **Windows (PowerShell):**
  ```powershell
  irm https://raw.githubusercontent.com/s-b-repo/need-for-kassie/main/install.ps1 | iex
  ```
- **Linux / macOS (Terminal):**
  ```sh
  curl -fsSL https://raw.githubusercontent.com/s-b-repo/need-for-kassie/main/install.sh | sh
  ```

Both installers (`install.sh`, `install.ps1`) and the self-healing launchers (`run.sh`, `run.bat`) enforce:

- **Strict HTTPS (TLS 1.2+) & URL origin allowlist:** downloads are restricted exclusively to `https://api.github.com/repos/s-b-repo/need-for-kassie/`, `https://github.com/s-b-repo/need-for-kassie/releases/download/`, `https://objects.githubusercontent.com/`, and `https://nodejs.org/dist/`. Any non-HTTPS URL, embedded credentials, path traversal (`..`), or off-origin download is refused (`--proto =https --proto-redir =https --tlsv1.2` in `curl`; TLS 1.2/1.3 in PowerShell).
- **Fail-closed SHA-256 verification:** release archives are verified against release `SHA256SUMS*.txt` and portable Node.js 24 LTS binaries are verified against `SHASUMS256.txt` before extraction. A missing checksum fails closed unless you explicitly opt in with `--allow-unverified` (Linux/macOS) or `$env:NFK_ALLOW_UNVERIFIED=1` (Windows); a checksum mismatch is always rejected.
- **Archive traversal & symlink escape guard:** `.tar.gz` and `.zip` archives are inspected prior to extraction to reject absolute paths, drive-letter paths, `..` zip-slip entries, special device nodes, and symlinks or hardlinks escaping the extraction directory.
- **Private temp directories & runtime reuse:** installers run with `umask 077` / private temp directories cleaned on `EXIT`/`INT`/`TERM` traps and reuse an existing verified `.node` Node.js 20+/24 runtime across updates without re-downloading.
- **Hardened local server & desktop window:** `play.mjs` enforces loopback-only HTTP/WebSocket binding, `Origin` + per-launch capability token checks, WebSocket connection/message rate limits, symlink-contained static file serving under `public/`, weak `ETag` + `304 Not Modified` caching, gzip compression, and strict security headers (`Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cross-Origin-Opener-Policy: same-origin`, `Permissions-Policy`). `desktop/main.cjs` enforces `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webSecurity: true`, blocks non-local navigation/redirects/webviews, and denies unnecessary browser permissions.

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

Need for Kassie supports five serverless P2P transport modes covering local Wi-Fi, open internet
(including behind symmetric CGNAT), multi-hop onion circuits, and full I2P `.b32.i2p` tunnels:

1. **Instant LAN / Wi-Fi discovery (`net/lan.mjs`).** Before waiting on the internet, the game sends a
   local UDPv4 multicast (`239.255.77.77:42779`, TTL 1) and subnet broadcast probe carrying a signed
   record and `roomHash`. Two PCs on the same Wi-Fi or hotspot verify each other's Ed25519 signature +
   proof of work, pin the peer address to the packet's actual local source IP, and connect directly in
   milliseconds. Players can also select **LAN Wi-Fi** mode (including under `--offline`) to play locally
   with zero DoH/DHT traffic. Private addresses are accepted *only* from this local subnet listener —
   `net/addr.mjs` `isPublic()` remains strict for DHT, PEX, and I2P.
2. **Signed NetDB Gossip & Universal `nfk1:` Invite Tickets (`net/netdb.mjs`).** Every mesh node runs
   an I2P-style decentralized peer NetDB (`~/.config/need-for-kassie/netdb.json`, mode `0600`) that
   stores Ed25519+PoW verified signed peer records (advertising each peer's X25519 `onion` key,
   volunteer `relay` status, and optional `.b32.i2p` tunnel) with TTL pruning and a `/16` subnet
   anti-eclipse cap (`maxPerSubnet16 = 6`). Connected peers periodically gossip signed NetDB batches
   (`k: 'netdb'`, room-isolated for private rooms) so peers stay discoverable even if DHT routers are
   slow or unreachable. Any player can click **Copy Invite Ticket** to share a compact `nfk1:<base64url>`
   ticket (`<= 1200` chars) encoding their room code, `compat` tag, direct endpoints, volunteer onion
   relays, and/or `.b32.i2p` address for one-paste joining across the internet.
3. **DNS & Mainline DHT (`net/doh.mjs`, `net/dht.mjs`).** For Internet P2P and Private Rooms, bootstrap
   routers (`router.bittorrent.com`, `dht.transmissionbt.com`, `router.utorrent.com`) are looked up
   over HTTPS at Cloudflare, Google and Quad9 (2-of-3 quorum; Quad9 uses RFC 8484 wire format over
   HTTP/2). Nodes saved in `~/.config/need-for-kassie/dht-nodes.json` accelerate startup. Lobby keys
   use `sha1('nfk-mesh-1|<compat>|lobby')` or `sha1('nfk-mesh-1|<compat>|room|<ROOM>')`.
4. **Post-Quantum Handshakes & NAT Reflection (`net/session.mjs`, `net/mesh.mjs`).** Players open
   hybrid post-quantum (`X25519 + ML-KEM-768`) mutually authenticated sessions. Peers reflect observed
   UDP endpoints (`you`) during record exchange so each node detects cone vs. symmetric CGNAT and
   automatically escalates unreachable routes.
5. **Multi-Hop Onion Relay (`net/onion.mjs`).** Two players behind strict symmetric CGNAT (or anyone
   selecting **Onion Relay** mode) route traffic through volunteer internet peers using layered
   `X25519 + HKDF-SHA256 + ChaCha20-Poly1305` onion cells (`ONION_MAGIC = 0x4f`, 1024-packet sliding
   replay window, AEAD-layered return paths, per-circuit rate limits, and MTU-safe chunking under
   1452 B). Each hop peels only its own routing header and never sees inner plaintext gameplay or both
   endpoints simultaneously; the inner session remains end-to-end post-quantum encrypted.
6. **Full Bidirectional I2P Only (`.b32.i2p`) Transport (`net/i2p.mjs`).** Players running a local I2P
   router (`i2pd` or Java I2P with SAM v3 on `127.0.0.1:7656`) can choose **I2P Only** (also available
   under `--offline`). In `i2pOnly` mode, the mesh binds **zero clearnet UDP sockets** and skips DoH
   and BitTorrent DHT completely — zero clearnet IP exposure. Peer discovery, `NAMING LOOKUP`
   (including `ME` for the canonical `.b32.i2p` address with SHA-256 base32 pinning), and all live
   encrypted gameplay frames (`NFK1` binary datagrams `<= 1536` B) run bidirectionally over local
   loopback SAM v3 tunnels. Hybrid Internet + I2P mode bridges clearnet peers and `.b32.i2p` peers in
   the same world.
7. **Built-in Native Cloudflare Quick Tunnel P2P Failover (`net/cfnative.mjs`, `net/capnp.mjs`, `net/tunnel.mjs`).**
   When a host enables **Cloudflare Tunnel Failover** (or clicks **Spin up CF Tunnel** in the Online
   Hub / **F7**), the game binds a strictly loopback-only WebSocket bridge (`127.0.0.1:0`,
   `/nfk-p2p?t=<24-hex-token>`, constant-time verified). With **zero external binary required**, the
   built-in pure Node.js Quick Tunnel client (`net/cfnative.mjs` + `net/capnp.mjs`) provisions an
   ephemeral `https://<id>.trycloudflare.com` tunnel via `POST https://api.trycloudflare.com/tunnel`,
   discovers Cloudflare edge nodes via DNS SRV `_v2-origintunneld._tcp.argotunnel.com`, connects
   outbound TLS 1.3 (`ALPN: h2`, SNI `h2.cftunnel.com`, port `7844`) running an HTTP/2 reverse server
   (`http2.performServerHandshake`), authenticates with Cap'n Proto RPC
   (`RegistrationServer.registerConnection`), and bridges incoming WebSocket upgrade streams directly
   to the local loopback WS server. If an external `cloudflared` binary is installed (`PATH` or
   `NFK_CLOUDFLARED`), `engine: 'auto'` seamlessly uses it (adding QUIC support) and falls back to the
   built-in native port whenever `cloudflared` is absent. The live `{ url, token, peer }` failover is
   embedded directly inside **Copy Invite Ticket** (`nfk1:...`). When a friend joins using the ticket,
   the mesh tries **LAN → Direct UDP → Multi-Hop Onion → I2P** first; if strict firewalls or CGNAT
   blackhole all UDP within `4.5 s`, it automatically fails over to `wss://<id>.trycloudflare.com/nfk-p2p`
   over HTTPS port 443. The tunnel carries the exact same end-to-end **X25519 + ML-KEM-768**
   `session.mjs` frames pinned to the host's Ed25519 ID, so Cloudflare's edge cannot read or forge
   gameplay traffic. Strictly disabled in **I2P Only**, **LAN Wi-Fi**, and `--offline` modes.

### Vivid remote car sync & structured multiplayer events

- **Compact FX state (`net/bridge.mjs`, `public/meshcars.js`, `public/mpFx.js`):** Alongside position,
  heading, velocity and build, states optionally carry a compact 12-bit `fx` bitmask (boost flames,
  overdrive surge, brake lamps, drifting, headlights, brights flash, hazards, left/right indicators,
  KSS blue-light strobe, stealth lights-out, kinetic shunt) plus quantized steering (`st`), bonnet
  damage (`dmg`), exhaust backfire (`bf`) and underglow pattern (`gm`). Remote cars emit pooled drift
  smoke, backfire pops, distance-attenuated stereo horns, and net-safe clamped car-to-car collision /
  shunt impulses (`<= 14 m/s`, verified inside `anticheat.js` bounds).
- **Per-channel structured events (`net/protocol.mjs`, `public/mpTransport.js`):** Multiplayer mode
  envelopes (`mp-race-*`, `mp-duel-*`, `mp-crown-*`, `mp-convoy-*`, `mp-spin-hype`, `mp-shunt`,
  `mp-chat`, `mp-horn`, `mp-ping`, `mp-ack`, `mp-sync-*`) travel inside `mesh-world-event` (`<= 960 B`
  JSON, depth `<= 5`, prototype-key & XSS/bidi/URI-scheme sanitized, sender pinned to the authenticated
  Ed25519 peer ID). `net/mesh.mjs` applies independent per-channel rate buckets (`gameplay` 8/s burst 20,
  `social` 2/s burst 6, `control` 6/s burst 12) so chat or horn bursts never starve race/crown traffic,
  and `net/bridge.mjs` supports unicast `to` routing for 1v1 events. Keepalive pings track live EWMA RTT
  every 5 seconds for all world members.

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
| Optional loopback-only (`127.0.0.1` / `::1`) I2P SAM v3 bidirectional transport with streaming oversized-datagram discard, `.b32.i2p` SHA-256 lookup pinning, and strict signed-record / `NFK1` frame validation (`net/i2p.mjs`) | SAM control-line injection, destination spoofing, clearnet IP leak in `i2pOnly` mode |
| Multi-hop X25519 + HKDF-SHA256 + ChaCha20-Poly1305 onion circuits (`net/onion.mjs`) with 1024-packet replay windows, return-source pinning, per-circuit rate limits, and `/16` NetDB anti-eclipse caps (`net/netdb.mjs`) | Relay eavesdropping, relay traffic amplification, replay attacks, Sybil `/16` NetDB eclipse |
| Optional Cloudflare Quick Tunnel failover (`net/tunnel.mjs`) strictly allowlisting `https://*.trycloudflare.com`, constant-time 96-bit `/nfk-p2p?t=` capability tokens, per-connection rate/frame caps, E2E post-quantum `session.mjs` framing, and guaranteed child teardown (disabled in `i2pOnly`/`lanOnly`/`--offline`) | SSRF to arbitrary hosts, scanner attachment, Cloudflare edge eavesdropping, orphan `cloudflared` processes, clearnet leaks |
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

### Full I2P SAM v3 transport (`I2P Only` & hybrid)

Players who run a local I2P router (`i2pd` or Java I2P) can supply its loopback SAM v3 port (default
`7656`) in the online lobby, Online Hub (`U`), or **F7** (`net/i2p.mjs`). I2P is strictly opt-in and
always loopback-only (`127.0.0.1` or `::1`):

- **I2P Only (`.b32.i2p`):** Binds **zero** clearnet UDP sockets and skips DoH and BitTorrent DHT
  completely. Both signed peer records and live encrypted gameplay frames (`NFK1` binary datagrams up
  to 1536 B carrying post-quantum `session.mjs` frames or onion cells) flow bidirectionally over SAM
  v3. Share your `.b32.i2p` address or an `nfk1:` Universal Invite Ticket to play with zero clearnet
  IP exposure.
- **Hybrid Internet + I2P:** Exchanges verified signed peer records over I2P alongside clearnet
  NetDB/DHT and lets clearnet and `.b32.i2p` peers meet in the same world.
- **Framing & anti-spoof hardening:** Oversized SAM datagrams are discarded in streaming fashion
  without buffering untrusted bytes as SAM control lines (`#48`), `NAMING LOOKUP` replies for 52-char
  `.b32.i2p` addresses are SHA-256 pinned to their returned destination, and an unreachable SAM bridge
  degrades cleanly without disturbing regular multiplayer.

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
| `~/.config/need-for-kassie/netdb.json` | Verified Ed25519+PoW signed NetDB peer & volunteer relay records with `/16` anti-eclipse cap (mode 0600, atomic rename) |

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
