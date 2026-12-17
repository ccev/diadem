---
title: Configuration
description: Reference for Diadem's config
---

Diadem reads configuration from `src/lib/server/config.toml`, which should be linked from `config/config.toml`.

Each option is either for the server or the client. Note that all client options are publicly accessible.

```toml
[server]
[client]
```

## `server.log`

```toml
[server.log]
level = "info"
# file = "/var/log/diadem.log"
```

- `level`: log level (`crit`, `error`, `warning`, `info`, `debug`)
- `file`: optional rotating log output path

## `server.golbat`

```toml
[server.golbat]
url = "http://127.0.0.1:9001"
secret = ""
grpc = "127.0.0.1:50001"
defaultNestName = "Unknown Nest"
```

- `url`: Golbat base URL, must be accessible to Diadem's server
- `secret`: Must match your configured Golbat secret
- `grpc`: Optional. Golbat's gRPC target (`host:port`), see below
- `fortApi`: Optional, default `true`. Set to `false` to keep gyms, pokéstops and stations on SQL even when Golbat offers the fort API (this also bypasses gRPC for them). Useful for benchmarking the three paths.
- `defaultNestName`: The default nest name, as configured in Fletchling

### Golbat Fort API

It's recommended to enable in-memory forts in Golbat
(Golbat Config -> `fort_in_memory = true` + optional `preload = true`).
Diadem will then serve pokestops, gyms and stations from Golbat direclty, instead of having to go through the database.
Detection is automatic; set `fortApi = false` under `[server.golbat]` to opt out and stay on SQL regardless.

### Golbat gRPC API

When your Golbat supports gRPC, set `grpc` to that `host:port`. Diadem then runs gym, pokéstop, station and pokémon map scans over gRPC with protobuf encoding, which is markedly cheaper than the JSON HTTP API on large responses.

If a gRPC call fails for any reason, Diadem falls back to the HTTP API for that request, and for forts to SQL after that, so the map keeps working. Unset `grpc` to compare against the HTTP path.

The gRPC connection is plaintext. Keep it on a private network, as with Golbat's HTTP port.

## `server.readLoad`

All external/scanner SQL reads, including counts, search, and fort API fallbacks, share a bounded **per-application-worker** budget. The internal user/session database and mutations are not affected. No map results or permissions are cached.

```toml
[server.readLoad]
concurrency = 4
queueLimit = 16
queueTimeoutMs = 1000
statementTimeoutMs = 8000
deadline = "auto"
```

- `concurrency`: active reads, including connection acquisition and cleanup (integer 1–32).
- `queueLimit`: maximum waiting reads (integer 0–256). Zero rejects immediately when busy.
- `queueTimeoutMs`: maximum admission wait (integer 1–10000).
- `statementTimeoutMs`: server statement deadline in milliseconds (integer 100–60000).
- `deadline`: `auto`, `mysql`, or `mariadb`. Auto detects the server using `SELECT VERSION()`. Explicit values are for compatible servers/proxies whose version strings cannot be detected; they do **not** bypass deadline setup failures.

Defaults are shown above. Invalid settings fail startup. Saturation, expired waits and statement timeouts return HTTP 503 (or per-type `status: 503` in `/api/forts`), never successful empty map results. No SQL retries are added. Existing API-to-SQL fallback reads use this same budget.

MySQL 5.7.8+ reads the session's `max_execution_time`, installs the requested deadline (preserving any stricter inherited limit), and restores the original value before returning a connection to the dedicated external pool; failed cleanup destroys the connection. This covers SELECTs, CTEs and UNIONs without injecting optimizer hints. MariaDB 10.1.2+ uses `SET STATEMENT max_statement_time=… FOR …`, with seconds converted from milliseconds and no persistent session changes. Existing queries using CTEs still require the corresponding server's CTE support (MySQL 8+, MariaDB 10.2+). Stock server read deadlines are execution limits, not a guarantee of a precise wall-clock cancellation instant; do not use these helpers for writes or transactions.

Unknown/unsupported servers fail closed before data reads. Setup failures also fail closed: reads are never retried without a deadline. A separate transport watchdog destroys stuck connections after the statement budget plus one second; it is **not** the server deadline. Connection setup has its own timeout of at most five seconds.

Choose `DIADEM_WORKERS` and `concurrency` together: the process-group maximum is workers × concurrency, not a single cluster-wide SQL limit. Separate launchers/hosts have separate budgets. Keep the scanner database user read-only.

## `server.liveStats`

```toml
[server.liveStats]
pokemonRefreshSeconds = 180
fortRefreshSeconds = 3600
staleSeconds = 86400
```

- `pokemonRefreshSeconds`: global Pokémon count refresh interval (integer 120–86400 seconds).
- `fortRefreshSeconds`: static gym/Pokéstop total refresh interval (integer 300–604800 seconds).
- `staleSeconds`: additional last-known-good retention after each refresh interval (integer 3600–604800 seconds).

The successful `/api/stats/live` response remains `{ pokemon, pokestops, gyms }`. Stale counters return immediately while one producer refreshes them. Failed refreshes preserve the last-known-good data and back off for ten seconds. Cold requests or requests beyond retention fail with 503 and `Retry-After: 10` if no valid counters can be obtained; no fabricated zero is cached.

`node cluster.mjs` shares only these small global counters through its primary process. Entries are namespaced by a digest of backend/database configuration and cache policy. The coordinator is bounded to 32 entries and accepts only small counter payloads. Refresh leases expire after 45 seconds, late producers are fenced, and dead/disconnected workers release leases. Cold followers poll boundedly instead of accumulating primary-side waiters. IPC failure uses locally known stale counters or 503, **not** independent backend refreshes. Single-worker, direct adapter-node and development launches use an in-process coordinator and singleflight. No Redis or schema changes are needed. Separate primary processes/hosts do not share counters.

Refresh work times out after 35 seconds. Fort count statements are additionally capped at eight seconds (or the shorter configured SQL deadline), keeping their admission, connection, execution and cleanup bounds below the refresh lease even with the largest allowed queue wait. The transport watchdog is only a recovery safeguard; server-side SQL deadlines still apply.

Pokémon counts use the existing Golbat HTTP v3 scan's **whole-tree `total` metadata**, independent of its bounding box ([public API documentation](https://github.com/UnownHash/Golbat/blob/main/api.md)). A zero-area box and positive result limit of one avoid a world-wide materialized list and ambiguous `limit = 0` behavior. Returned rows, `examined` and `skipped` are not counts. Backends without valid v3 `total` metadata cannot provide this statistic: Diadem keeps stale data or returns 503, without SQL/world-scan fallbacks or requiring a new endpoint.

## `server.talonflame`

Optional. Set `url = "http://127.0.0.1:9042"` under `[server.talonflame]` to use Talonflame's nest API instead of Fletchling SQL. The URL must be accessible to Diadem's server.

## `server.dragonite`

```toml
[server.dragonite]
url = "http://127.0.0.1:7272"
secret = ""
```

Only used for scout.

- `url`: Dragonite base URL, must be accessible to Diadem's server
- `secret`: Must match your configured Dragonite secret

## `server.koji`

```toml
[server.koji]
url = "http://127.0.0.1:8080"
secret = "secret"
projectName = "reactmap"
```

Koji is optional. It's used for area-based permissions, area search and in the coverage map.

- `url`: Koji base URL, must be accessible to Diadem's server
- `secret`: Must match your configured Koji secret
- `projectName`: The project name used to fetch areas from

By default, Diadem shows a Globe icon for areas in the search menu. You can configure the displayed icon per area
by setting a `lucideIcon` property in Koji.
[You can find supported icons here.](https://lucide.dev/icons/) Make sure to convert the icon name from `kebab-case` to `PascalCase`.

## Reverse Geocoding

Diadem supports different geocoding providers for address search. 

Out of all options, Photon is the best fit and can be used across your mapping stack. [Find how to set it up here](/guides/photon).

### Geometry

When searching for a place, Diadem can show the resulting geometry on the map. These are not supported by all providers.
- Photon
    - Option 1: Run Photon with `-full-geometries` and set `hasGeometries` to true 
(requires ~600 GB for a planet import, [more details here](https://github.com/komoot/photon/pull/823))
    - Option 2: Configure Nominatim. When a user select a search result, geometries are fetched from Nominatim 
(jumping is instant, displaying the result may take a little)
- Pelias: Not supported
- Nominatim: Supported

### `server.photon`

```toml
[server.photon]
url = "https://photon.komoot.io/"
# basicAuth = "user:pass"
#hasGeometries = false
```

- `hasGeomtries`: If you run Photon with `-full-geometries`, set to true

### `server.pelias`

```toml
[server.pelias]
url = "https://api.geocode.earth/"
# apiKey = "..."
# basicAuth = "user:pass"
```

### `server.nominatim`

```toml
[server.nominatim]
url = "https://nominatim.openstreetmap.org/"
# basicAuth = "user:pass"
#userAgent = "Diadem / Contact: name@email.com"
```

- `userAgent`: Set this to something unique if you're using public nominatim

## `server.biomes`

```toml
[server.biomes]
url = "https://biomes.example.com"
# secret = "YOUR_SECRET"
```

Optional Biomes API integration. There is no public service, you'd have to make your own.

- `url`: Biomes API base URL, accessible from Diadem's server (has to follow the [Biomes API](/reference/biomes))
- `secret`: Optional bearer token for deployments requiring authentication

Without a non-empty `url`, Biomes is completely disabled. Remember to grant users the `biome` permission.

## `server.auth`

```toml
[server.auth]
enabled = true
optional = true
secret = ""
baseUrl = ""
```

- `enabled`: Enables authentication
- `optional`: If `true`, show a login prompt in the menu. If `false`, lock the app behind a login prompt.
- `secret`: Required when enabled. Random 32+ chars used to sign/encrypt auth cookies and OAuth tokens. Can also be set via the `BETTER_AUTH_SECRET` or `AUTH_SECRET` env var.
- `baseUrl`: Required when enabled. Public app URL (scheme + host only), e.g. `https://map.example.com`.

```toml
[server.auth.discord]
clientId = ""
clientSecret = ""
```

Currently, only Discord auth is supported.

Get your client ID and secret by setting up an application in the [Discord Developer Portal](https://discord.com/developers/applications)
and enabling OAuth2. The callback URL is `<baseUrl>/api/auth/callback/discord` — register this exact URL in the Discord OAuth app's redirect list.

## `client.discord`

```toml
[client.discord]
serverLink = "https://discord.com/invite/..."
serverId = "123..."
```

Client-facing Discord metadata used in UI. Server ID is used to check membership before prompting to join the server.

## `server.permissions`

Permission rules are an array of sets:

```toml
[[server.permissions]]
# everyone = true
# loggedIn = true
# guildId = "123..."
# roleId = "123..."
# areas = ["London"]
features = ["gym*", "quest"]
```

Rules are additive. For every rule a user matches, they get access to all its areas and features. `config.example.toml` shows some examples.

Rule match fields:

- `everyone` (bool)
- `loggedIn` (bool)
- `guildId` (Discord guild id)
- `roleId` (Discord role id)

Grant fields:

- `areas`: Koji area names (optional)
- `features`: one or more feature keys

Feature keys are granular. The bare family keys are the **narrow** grant; the `*`-suffixed
key grants the whole family, and `*` grants everything. Umbrella wildcards group several
features together (e.g. `map_object*`, `tool*`). Data you are not permitted to see is never
sent by the server, and features you cannot access are hidden in the UI (including the search
index and the search box itself).

:::caution[Breaking change]
`pokemon`, `pokestop`, `gym`, and `station` previously granted the **entire** family. They
now grant only the narrow subset (basic pokemon / plain pokestop / plain gym / plain station).
Use the `*`-suffixed wildcard (`pokemon*`, `pokestop*`, `gym*`, `station*`) to restore the old
"whole family" behaviour. Configs using `*` are unaffected.
:::

Supported feature keys:

- `*` — everything
- **Pokemon:** `pokemon` (basic — no iv/pvp/cp/level), `pokemon_iv` (iv/cp/level), `pokemon_pvp` (full — iv + pvp), `pokemon*`
- **Pokestops:** `pokestop` (plain), `quest`, `invasion`, `lure`, `contest`, `kecleon`, `golden_pokestop`, `pokestop*`
- **Gyms:** `gym` (plain), `raid`, `gym*`
- **Stations:** `station` (plain), `max_battle`, `station*`
- **Other map objects:** `nest`, `biome`, `tappable`, `s2cell`, `spawnpoint`, `route`
- **Tools:** `scout`, `coverage_map`, `wayfarer_map`
- **UI:** `search`, `weather`

Umbrella wildcards bundle several of the above:

- `map_object*` — every map object (`pokemon*`, `pokestop*`, `gym*`, `station*` and all minor map objects)
- `minor_map_object*` — map objects with no sub-features (`nest`, `biome`, `tappable`, `s2cell`, `spawnpoint`, `route`)
- `tool*` — `scout`, `coverage_map`, `wayfarer_map`
- `ui*` — `search`, `weather`

## `server.limits`

Rate-limiting is pretty bare-bones, but should work.

Controls request limits and optional rate limiting.

```toml
[server.limits]
enableRateLimiting = false
nonDeltaMultiplier = 3
heavyFilterMultiplier = 2
heavyFilterRatio = 0.2
```

- `enableRateLimiting`: turn limiter on/off
- `nonDeltaMultiplier`: extra cost for full queries
- `heavyFilterMultiplier`: extra cost for highly filtered full queries
- `heavyFilterRatio`: threshold for what is considered a heavy filter query

Per-type overrides:

```toml
[server.limits.pokemon]
requestLimit = 10000
rateLimit = 2000000
rateLimitTime = 3600
```

Available keys:

- `pokemon`, `pokestop`, `gym`, `station`, `nest`, `biome`, `spawnpoint`, `route`, `tappable`, `s2cell`

## `server.encounterIdObfuscation`

Encrypts encounter IDs before sending them to clients, and decrypts incoming IDs on the server.

```toml
[server.encounterIdObfuscation]
enabled = false
secret = ""
```

- `enabled`: Set true to enable
- `secret`: Required when enabled. A random 32-byte key encoded as 64 hexadecimal characters. Generate one with:

  ```sh
  openssl rand -hex 32
  ```

## `server.tuning`

```toml
[server.tuning]
cpuWorkers = 1
```

- `cpuWorkers`: CPU worker threads per Node process for map permission geometry and encounter ID
  encryption. Omitted or `0` runs work on the main thread.
  Start with `1` and measure before increasing

## `server.db` and `server.internalDb`

```toml
[server.db]
host = "127.0.0.1"
port = 3306
database = "golbat"
user = ""
password = ""

[server.internalDb]
host = "127.0.0.1"
port = 3306
database = "diadem"
user = ""
password = ""
```

- `server.db`: external Golbat DB used for data queries (user needs SELECT permissions)
- `server.internalDb`: internal Diadem DB used for users/sessions (user needs ALL permissions)

## `client.general`

```toml
[client.general]
mapName = "Diadem"
defaultLocale = "en"
customHome = false
defaultLat = 51.516855
defaultLon = -0.080500
defaultZoom = 15
centerOnIp = true
onboarding = true
# minZoom = 0
# maxZoom = 20
url = ""
image = ""
description = ""
allowCrawlers = false
disallowedPaths = []
msgpack = true
```

- branding and defaults for map and metadata
- `defaultLocale`: Language of unprefixed public pages (including `/`), server-rendered link previews, and geocoding requests that omit a language. The actual UI is based on the user's preferences
- `customHome`: When true, `/` renders custom home and map moves to `/map`
- `defaultLat`, `defaultLon`, `defaultZoom`: The default map position for first-time users
- `centerOnIp` (default `true`) uses Cloudflare's approximate location on first visit. Enable **Add visitor location headers** under [Managed Transforms](https://developers.cloudflare.com/rules/transform/managed-transforms/configure/) and keep `/api/user/settings` uncached. Missing coordinates fall back to the defaults.
- `onboarding` (default `true`) shows setup to new users. Restart it from **Profile → Advanced**.
- `minZoom`, `maxZoom`: Locking users into a map zoom range
- `url`, `image`, `description`: SEO/OpenGraph metadata
- `allowCrawlers`, `disallowedPaths`: Crawl settings for `robots.txt`, page metadata, and `/sitemap.xml`. When crawling is enabled, `robots.txt` advertises a sitemap of stable public pages and their language variants.
- `msgpack`: Default `true`. The map client and API exchange MessagePack, which is about a fifth smaller than JSON but costs roughly three times the CPU to encode and decode on both ends. Set to `false` to use JSON instead, which is the better trade on a CPU-bound server or for clients on fast connections.

## `server.staticMap`

```toml
[server.staticMap]
enabled = false
url = "https://tiles.example.com"
diademUrl = "https://map.example.com"
# style = "positron"
```

Controls static map rendering for link previews. It's recommended to use [Rampardos](https://github.com/lenisko/rampardos)
or [SwiftTileserverCache](https://github.com/123FLO321/SwiftTileserverCache).

- `url`: Base Tileserver URL, as accessible from your Diadem server
- `diademUrl`: Public Diadem URL, used for image links
- `style`: Optional map style id override, otherwise uses the default light [Map Style ID](#clientmapstyles)

## `client.tools`

```toml
[client.tools]
showToolsMenu = true
coverageMap = true
scout = true
```

Enables/disables the different tools. `showToolsMenu` disables the Tools menu altogether.

## `client.mapPositions`

```toml
[client.mapPositions]
coverageMapLat = 51.516855
coverageMapLon = -0.080500
coverageMapZoom = 10

# Static UI
styleLat = 53.563
styleLon = 9.979
styleZoom = 12
coverageLat = 53.563
coverageLon = 9.979
coverageZoom = 5.5
scoutLat = 53.563
scoutLon = 9.979
scoutZoom = 10.5
```

There are a couple of maps used throughout Diadem that are independent of the main map.
Use this to control where they're positioned.

- `coverageMap...`: The initial position when opening the coverage map
- `style...`: Position for style previews in the profile menu
- `coverage...`, `scout...`: Background maps used in Tools menu links

## `client.mapStyles`

Array of map style definitions.

```toml
[[client.mapStyles]]
id = "positron"
name = "Positron"
url = "https://.../style.json"
# default = "light"
# theme = "light"
# attribution = '<a href="https://...">Map data attribution</a>'
```

Supported keys:

- `id`: unique id
- `name`: display name
- `url`: style URL
- `default`: optional `light` or `dark`
- `theme`: optional `light`, `dark`, or `satellite`
- `attribution`: optional attribution HTML. MapLibre automatically reads attribution from vector
  style sources and TileJSON metadata. Set this for direct raster tile templates when the provider
  does not supply attribution metadata.

Provider attribution and branding requirements vary. Ensure each configured style meets its
provider's current terms; hiding attribution only in an application menu may not be sufficient.

## `client.uiconSets`

Configure any UIcon repo.

```toml
[[client.uiconSets]]
id = "internalName"
name = "User-facing name"
url = "https://raw.githubusercontent.com/.../"
# base = { scale = 1 }
# pokemon = { default = true, scale = 0.5 }
```

- One set should use id `DEFAULT`, it's expected for that to be [wwm-uicons](https://github.com/watwowmap/wwm-uicons).
- `url` must be a valid link to a repo that follows the UIcon standard
- You should never change or remove an ID, as this may cause the site to break for your existing users

Modifiers can be used to adjust sizing and positioning for icons on the map.

- `base` is applied to all icons
- Supported modifier keys: `pokemon`, `pokestop`, `gym`, `station`, `tappable`, `quest`, `invasion`, `max_battle`, `raid_pokemon`, `raid_pokemon_6`, `raid_egg`, `raid_egg_6`
- Supported modifier fields:
  - `default` to make this the default set for this object
  - `scale` to modify the icon's size
  - `offsetX`/`offsetY` to modify the icon's position
  - `spacing` to control the space between icons, when they can be displayed as an array
