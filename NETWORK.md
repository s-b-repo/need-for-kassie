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
5. **Nearest world.** The player pings the players it reached and joins the open world whose member
   answers fastest; on a tie, the fuller world. If no world has room, it starts one and announces it.
6. **Introductions.** The member it joined through vouches for it to the others. It then reaches each
   of them directly, or by an introduction in which both sides send at once to open their routers, or
   through a relay. (`net/mesh.mjs`)

## Layers of protection

| Layer | What it stops |
| --- | --- |
| DoH quorum (2 of 3 resolvers) | A poisoned DNS answer steering the player into an attacker's swarm |
| Strict bencode, reply matching, per-IP rate limits, no private addresses from strangers (DHT) | Malformed packets, spoofed replies, floods, being used to scan the player's LAN |
| Ed25519 identities with proof of work (18 bits) | Cheap fake players (Sybils) |
| Signed records, newer sequence wins, freshness limits | Forged or replayed player information |
| Hybrid X25519 + ML-KEM-768 handshake, mutual signatures, pinned peer id | Eavesdropping (including later by quantum computers), impersonation, man-in-the-middle |
| ChaCha20-Poly1305 frames, 1024-frame replay window, keys per direction | Tampering, replay, reflection |
| Strict message shapes, 16 KB message cap, sealed fragments with bounded reassembly | Parser abuse, memory exhaustion |
| Half-open handshakes expire after 5 s; strangers are evicted before world members | Slot exhaustion by strangers |
| Anti-cheat referee on every car, kicks, 30-minute bans, member reports | Speed, teleport, clock (speed-hack) and acceleration cheats |
| Relays see only sealed packets and are rate-limited per pair | A relay reading, forging or flooding traffic |

The bridge, not the page, stamps the sequence number and time on the player's own states. It also
strips unknown fields and refuses builds the game would not allow.

## Anti-cheat

Every player referees every other player's car from the states it receives (`public/anticheat.js`):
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

## Files on the player's machine

| File | What |
| --- | --- |
| `~/.config/need-for-kassie/mesh-identity.json` | The player's private key and proof of work (mode 0600) |
| `~/.config/need-for-kassie/dht-nodes.json` | Up to 64 public DHT node addresses from the last session (mode 0600) |

## Testing

`node --test tests/net.test.mjs` runs everything on 127.0.0.1:
- a private DHT swarm stands in for the public one;
- fake resolvers (one of them lying) stand in for DoH;
- a packet filter blocks the direct route between two players, so that they must use a relay;
- a cheater who teleports gets kicked.

It takes about 18 seconds and touches no outside network.

## Limits

- IPv4 only for now.
- Players behind symmetric NATs on both ends need a relay. Relays exist only where some player has
  opted in to relaying and has a reachable address.
- The DHT is public: anyone can see that an address is looking up or announcing the lobby key.
