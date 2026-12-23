# Astrosolve Server

A headless Node.js microservice that uses Astrometry.net for plate solving.

## Which doc do I need?

| I want to…                                                     | Read                                                             |
| -------------------------------------------------------------- | --------------------------------------------------------------- |
| Configure it, run it locally, manage keys, view analytics      | **This README** (below)                                         |
| Set up a **brand-new** server from scratch                     | [`scripts/deploy/SERVER-SETUP.md`](scripts/deploy/SERVER-SETUP.md)   |
| **Move** the backend to a new server (keeping access keys)     | [`scripts/deploy/MIGRATE-SERVER.md`](scripts/deploy/MIGRATE-SERVER.md) |
| Dry-run the setup scripts in a local VM first                  | [`scripts/deploy/local-test.md`](scripts/deploy/local-test.md)  |
| (Re)build the local catalog on the server                      | `scripts/deploy/rebuild-catalog.sh` — see [Catalog Builds](#catalog-builds) below |

## Environment Variables

All configuration is supplied via environment variables. The table below documents every supported variable, its default value, and its effect.

| Variable                              | Default                 | Description                                                                               |
| ------------------------------------- | ----------------------- | ----------------------------------------------------------------------------------------- |
| `ASTROSOLVE_PORT`                     | `3000`                  | API server port                                                                           |
| `ASTROSOLVE_HOST`                     | `0.0.0.0`               | API server host (use `0.0.0.0` in Docker)                                                 |
| `ASTROSOLVE_ORIGIN`                   | _(none — CORS blocked)_ | Allowed CORS origin(s). Comma-separate multiple. Use `localhost` to allow all (dev only). |
| `ASTROSOLVE_QUEUE_CONCURRENCY`        | `2`                     | Max concurrent plate-solve jobs                                                           |
| `ASTROSOLVE_QUEUE_MAX_SIZE`           | `10`                    | Max queued jobs before returning 503                                                      |
| `SOLVE_API_KEY_REQUIRED`              | `true`                  | Set to `false` to disable access-key auth                                                 |
| `ASTROSOLVE_TRUST_PROXY`              | `false`                 | Set to `true` when behind Cloudflare so rate limiting uses the real client IP             |
| `ASTROSOLVE_RATE_LIMIT_MAX`           | `5`                     | Max requests per IP per window (solve endpoint)                                           |
| `ASTROSOLVE_RATE_LIMIT_WINDOW`        | `1 minute`              | Rate-limit time window (e.g. `30 seconds`, `1 minute`)                                    |
| `ASTROSOLVE_HEALTH_RATE_LIMIT_MAX`    | `30`                    | Max requests per IP per minute on the health check (`GET /`)                              |
| `ASTROSOLVE_HEALTH_RATE_LIMIT_WINDOW` | `1 minute`              | Rate-limit time window for the health check endpoint                                      |
| `ASTROSOLVE_MEASURE_ENABLED`          | `true`                  | Set to `false` to switch off the image measurement (see [Image Measurement](#image-measurement)) |
| `ASTROSOLVE_MEASURE_TIMEOUT_MS`       | `5000`                  | Hard time limit of the image measurement of one solve, in milliseconds                   |

## Image Measurement

A solved field holds more catalogued galaxies than the exposure shows. After the plate solve the server therefore looks at the uploaded picture itself and reports, for each small galaxy and quasar, whether light is really there.

What a solve response carries:

- every object has `position: { x, y }`, its place in the picture as fractions of the width and height (origin top-left, y downward). Objects of the search circle that are not in the picture are no longer returned; a large object that overlaps the picture from outside is kept.
- every object has `visibility`: `{ snr, confirmed }` when it was measured, `null` when it was not (it is then neither confirmed nor rejected). `snr` is the excess of the median brightness over the local sky in units of its noise, and `confirmed` says whether it exceeds what empty sky reaches in the same picture.
- `details.measurement` is `{ status, durationMs, measured, confirmed }`. `status` is `measured`, `skipped` (the picture could not be decoded), `failed`, `timeout` or `disabled`.

How it works:

1. The upload is decoded with `sharp` to a greyscale working image (long side at most 2,500 px, never enlarged).
2. A disc is masked around every catalogued star, larger for brighter stars.
3. Each galaxy or quasar up to 120 px across is measured twice at its catalogued position: on its own aperture (half its size, at most 16 px, against an annulus outside the object) and on a 3 px core. Both compare the median brightness of the aperture with the median of the annulus. A median is used because the local catalogue only holds stars to magnitude 15: a fainter star that happens to lie in an aperture covers a minority of its pixels and barely moves the median, while the light of a galaxy does.
4. A star-like object (a quasar, a compact galaxy) can be narrower than the core and leave its median where it was. For those the mean of the core counts as a third measurement, but only when the light is centred on the catalogued position: the brightest spot of the core has to lie within 1.5 px, or 2.5 arcseconds if that is more, of it.
5. The same statistics at random positions of the picture (2,000 for each of four aperture radii, and 2,000 for the mean of the core) give its empty-sky level: the median of those values plus four times their robust spread, never less than 3. Taking the bulk of the distribution keeps the threshold where empty sky is, however many random positions hold a faint star.
6. A quasar is confirmed when one of its measurements exceeds its threshold.
7. A galaxy is held to more, because a galaxy catalogue holds many faint stars (GLADE+ rows matched from WISE and SuperCOSMOS in dense star fields, cluster stars around a globular cluster) and a star passes the core and compact measurements. A galaxy whose light could be a star is confirmed only by extended light: the median of its own aperture, when that aperture is larger than the core. Its light could be a star when its catalogue row is unverified (catalogue flag 1), when it lies within two catalogued radii of a globular cluster, or when the light at its position is less than two stellar scatters broader than a star of the same peak height. Any other galaxy is confirmed like a quasar.
8. The size of a star at a given peak height (the stellar locus) is read from the picture itself: local maxima of the smoothed picture are detected, up to 2,000 of them are measured (half-maximum radius and peak height), and per peak-height bin the stellar size and scatter come from the lower part of the size distribution, where the stars are. The catalogue stars cannot serve: in a stretched JPEG a star looks larger the brighter it is, and they are the bright, often clipped end. The locus is only used when it is tight (median scatter below 20% of the size); in a frame filled by a galaxy or a nebula the detected sources are its knots, and the size comparison is then skipped.

Not measured, and returned as before with `visibility: null`: stars, nebulae and clusters; objects more than 120 px across (the main galaxy of a frame); an object with a catalogued star on it (its centre is masked, or a masked star lies within half its aperture radius); and an object with too few usable pixels around it, for example at the edge of the picture.

The measurement runs in a worker thread and can never fail or hold up a solve: on an error or when the time limit passes, the objects are returned as usual with `visibility: null` and the status says why. Typical cost is 0.3 to 0.75 s per solve.

Known limits: a confirmed object means there is light at its position, not that the light is the object. A compact galaxy that is no broader than a star in the picture cannot be told from one and is not confirmed, unless its catalogued size gives it an aperture larger than the core; at coarse pixel scales most small galaxies are in that situation. Unverified catalogue rows are never confirmed by compact light alone.

Each solve event records `measure_status`, `measure_duration_ms`, `objects_measured` and `objects_confirmed`; the thresholds of the picture, whether the stellar locus was used, and how many galaxy candidates were held back as possible stars are in the `diagnostics` column.

## Local Development

To run the server locally, use Docker so the Astrometry.net system dependencies match production.

> Make sure Docker Desktop is running before building or starting the container.

### 1. Initialize databases (Astrometry indexes and Local Catalog)

```bash
cd tools/astrosolve/server
npm install
npm run init-db
```

This runs both `init-astrometry-db` (populates `data/astrometry/`) and `init-local-catalog-db` (creates `data/local-catalog/celestial.sqlite`).

> **Note:** `init-local-catalog-db` downloads its catalogs live, including
> Gaia DR3 G≤15 (~37M stars, fetched in RA/Dec tiles from the ESA archive in a
> bounded concurrent pool; expect roughly tens of minutes, not hours). The one
> file it does not fetch is GLADE+ (`gladep.dat.gz`, 1.9 GB): put it in the
> `glade/` folder of the download cache first (the build names the URL when the
> file is missing). The build produces a ~12.5 GB file (58M objects with their
> R-tree spatial indexes), so it needs a working network connection and ~30 GB
> of free disk. A source that cannot be loaded is reported and left for the
> next run, the other sources still load, and the build exits non-zero. The
> build is resumable: re-running skips already-loaded sources. `celestial.sqlite` is
> **not** committed to git and **not** baked into the Docker image. In
> production it is built **on the server, out-of-band** via
> `scripts/deploy/rebuild-catalog.sh` (a detached `docker run … npm run
> init-local-catalog-db`) and mounted read-only at runtime — exactly like the
> Astrometry.net FITS indexes. **Deploys never build it** (they just pull + swap
> the container); see `scripts/deploy/SERVER-SETUP.md` (§ Build the local catalog).

### 2. Build the image

```bash
cd tools/astrosolve/server
docker build -t astrosolve .
```

### 3. Run the server with mounted local data

For local development without access keys, set `SOLVE_API_KEY_REQUIRED=false` explicitly.

The `astrosolve.sqlite` file holds both access keys and the `solve_events`
analytics table. It must be bind-mounted so its contents survive container
restarts. Docker creates a directory (not a file) at the bind target if the
host path doesn't exist, so create the empty file once before the first run:

```bash
cd tools/astrosolve/server
mkdir -p data
touch data/astrosolve.sqlite

docker run --rm -p 3000:3000 \
  --name astrosolve \
  -e SOLVE_API_KEY_REQUIRED=false \
  -e ASTROSOLVE_ORIGIN=http://localhost:4200 \
  -v $(pwd)/data/astrosolve.sqlite:/usr/src/app/data/astrosolve.sqlite \
  -v $(pwd)/data/astrometry:/usr/src/app/data/astrometry:ro \
  -v $(pwd)/data/local-catalog:/usr/src/app/data/local-catalog \
  -v $(pwd)/data/uploads:/usr/src/app/data/uploads \
  astrosolve
```

### 4. View logs

```bash
docker ps
docker logs -f <CONTAINER_ID>
```

## Production

Production keeps heavy runtime data on the server, not in the image:

- Astrometry indexes are mounted from persistent host storage
- `celestial.sqlite` is built on the server **out-of-band** via
  `scripts/deploy/rebuild-catalog.sh` (detached, resumable) and mounted read-only
  from `data/local-catalog` on the host — never baked into the image and never
  built by a deploy (see `scripts/deploy/SERVER-SETUP.md`)
- uploads are mounted from persistent host storage

Use the setup runbook for the one-time server setup (from scratch), or the migration runbook to move an
existing server:

```bash
cat tools/astrosolve/server/scripts/deploy/SERVER-SETUP.md     # brand-new server
cat tools/astrosolve/server/scripts/deploy/MIGRATE-SERVER.md   # move to a new server (keeps access keys)
```

The deployment scripts are:

```bash
tools/astrosolve/server/scripts/deploy/1_server_init.sh    # one-time server bootstrap
tools/astrosolve/server/scripts/deploy/rebuild-catalog.sh  # build/refresh the local catalog (detached)
tools/astrosolve/server/scripts/deploy/3_restart.sh        # restart the container without pulling a new image
tools/astrosolve/server/scripts/deploy/4_stop.sh           # gracefully stop the container
tools/astrosolve/server/scripts/deploy/5_teardown.sh       # DESTRUCTIVE — wipe everything
```

Use `1_server_init.sh` for the one-time server bootstrap (Docker, deploy user, data
dirs, astrometry indexes). **Rollouts and rollbacks are done via GitHub Actions**
(the `release-deploy` workflow), not a script — a deploy just pulls the image and
swaps the API container; it never builds the catalog.

## Catalog Builds

The local celestial catalog (`data/local-catalog/celestial.sqlite`: OpenNGC,
HyperLEDA, GLADE+, Milliquas, the smaller nebula, cluster, planetary nebula,
supernova remnant, compact group and peculiar galaxy catalogs, Gaia DR3 G≤15,
popular names from the Stellarium name list, plus the R-tree spatial indexes) is built **out-of-band on the server**, never
by a deploy and never baked into the image. `rebuild-catalog.sh` runs the build **detached**
(`docker run -d`), so an SSH disconnect can't interrupt it, and the build is
**resumable**: each loaded source is recorded and skipped next time, and the
R-tree is rebuilt only when a source actually (re)loaded.

> Scripts are copied to `/opt/astrosolve/scripts/` by SERVER-SETUP.md step 3. Optional
> overrides: `APP_DIR` (default `/opt/astrosolve`) and `IMAGE` (default: the
> latest pulled astrosolve image).

### First-time build

Run it **after** the first deploy — the deploy is what pulls an image onto the
server, and until this build finishes the API serves **catalog-less** (it runs,
just without catalog labels):

```bash
# once, before the first build: the one source the build cannot download (see below)
mkdir -p /opt/astrosolve/data/local-catalog/cache/glade
# ...copy gladep.dat.gz (1.9 GB) into that folder...

/opt/astrosolve/scripts/rebuild-catalog.sh   # full download: allow a few hours (Gaia, HyperLEDA and GLADE+ dominate)
docker logs -f catalog-build                 # watch; safe to Ctrl-C / disconnect — the build keeps running
docker restart astrosolve                    # after "Database Ready": the API picks up the catalog
```

**The GLADE+ file.** Every source is downloaded by the build except GLADE+
(`gladep.dat.gz`, 1.9 GB), which is read from
`data/local-catalog/cache/glade/gladep.dat.gz`. Copy it there from a machine
that already has it (the cache of any earlier build), or download it from the
address the build prints when the file is missing. That address is a VizieR
mirror and is not always reachable, so **keep a copy of the file**. A build
without it still loads every other source, reports GLADE+ as not loaded and
exits non-zero; put the file in place and run the build again to add it.

A finished catalog is about **12.5 GB** (58 million objects) and its download
cache about 2.3 GB.

### Refresh (resumable — the gentle, common case)

To pick up new/changed sources without re-downloading everything:

```bash
/opt/astrosolve/scripts/rebuild-catalog.sh
docker restart astrosolve
```

It skips every already-loaded source and a consistent R-tree, so it's usually a
quick no-op; it only rebuilds the R-tree if something actually changed. The live
API is unaffected apart from the brief R-tree commit (if any).

### Upgrading an existing catalog in place

A source whose loader changed carries a versioned progress key (for example
`hyperleda_v3`), so the same resumable run upgrades an existing catalog: the
changed sources are replaced, the columns they need are added with
`ALTER TABLE`, the spatial index is rebuilt, and every unchanged source
(above all the Gaia sweep) is skipped. Each changed source is replaced in one
transaction, so a failed download or a short source leaves the old rows in place.

Do the upgrade on a **copy**, not on the file a running API is reading. The
index step replaces the single `objects_rtree` with three tiered R-trees
(`rtree_stars`, `rtree_dso_bright`, `rtree_dso_faint`); the API detects the
layout once at startup, so it must be restarted on the new file, and it must
run a version that knows the tiered layout:

```bash
cp data/local-catalog/celestial.sqlite /path/to/celestial.next.sqlite
LOCAL_CATALOG_DB=/path/to/celestial.next.sqlite npm run init-local-catalog-db
# swap the file in, then restart the API
```

| Variable            | Default                               | Purpose                                                |
| ------------------- | ------------------------------------- | ------------------------------------------------------ |
| `LOCAL_CATALOG_DB`  | `data/local-catalog/celestial.sqlite` | Database file to build or upgrade                      |
| `CATALOG_CACHE_DIR` | `data/local-catalog/cache`            | Download cache; a cached source is never fetched twice |

The build exits non-zero and names the source when one could not be loaded
(every mirror down, or fewer rows than its minimum). VizieR and SIMBAD requests
fall back from the CDS Strasbourg hosts to the CfA mirrors.

### Rolling out a release that changes the catalog

A release can change what the catalog holds (new sources, new columns, new
names). **A deploy never applies that**: it only swaps the API container, so
the catalog has to be brought up to date by hand, once, after the deploy.

**Order: code first, catalog second.** The API reads a catalog built by an
older release without trouble (new columns and indexes are detected when it
starts), so deploy the release as usual, then update the catalog. Until you
do, the site keeps working and shows the old data.

There are three ways to update it. The first is the safest.

**A. Upload a catalog built elsewhere (recommended).** Build and test the
catalog on another machine (see *Upgrading an existing catalog in place*),
then copy the finished file next to the live one and swap them. Nothing on
the server depends on outside services, and the API is down for the few
seconds of the restart.

```bash
# on the machine that holds the finished file (the build must have ended:
# no -journal or -wal file beside it). SERVER_IP, SSH_KEY as in SERVER-SETUP.md.
rsync -avP -e "ssh -i $SSH_KEY" /path/to/finished/celestial.sqlite \
  deploy@$SERVER_IP:/opt/astrosolve/data/local-catalog/celestial.next.sqlite

# recommended: the download cache too (2.3 GB), so the server can build later
# without fetching anything again. It holds the GLADE+ file. Run this from
# tools/astrosolve/server of the checkout the catalog was built in.
rsync -avP -e "ssh -i $SSH_KEY" data/local-catalog/cache/ \
  deploy@$SERVER_IP:/opt/astrosolve/data/local-catalog/cache/

# on the server, as the deploy user
cd /opt/astrosolve/data/local-catalog
ls -lh celestial.next.sqlite                     # same size as the file you sent
mv celestial.sqlite celestial.prev.sqlite        # keep the old one for a rollback
mv celestial.next.sqlite celestial.sqlite
docker restart astrosolve
```

Then solve a known field from the app and check its labels. To roll back,
swap the two files again and restart:

```bash
cd /opt/astrosolve/data/local-catalog
mv celestial.sqlite celestial.next.sqlite
mv celestial.prev.sqlite celestial.sqlite
docker restart astrosolve
```

Once the new catalog is confirmed, delete `celestial.prev.sqlite` to free its
space. The server needs room for both files during the swap: about 25 GB free.

**B. Build on a copy, on the server.** The same upgrade, run on the server
without touching the file the API is reading. It needs the GLADE+ file in the
cache (see *First-time build*) and the outside catalog services to be up.

```bash
cd /opt/astrosolve/data/local-catalog
cp celestial.sqlite celestial.next.sqlite
docker rm -f catalog-build 2>/dev/null || true
docker run -d --name catalog-build \
  -e LOCAL_CATALOG_DB=/usr/src/app/data/local-catalog/celestial.next.sqlite \
  -v /opt/astrosolve/data/local-catalog:/usr/src/app/data/local-catalog \
  "$(docker images --format '{{.Repository}}:{{.Tag}}' | grep astrosolve | head -1)" \
  npm run init-local-catalog-db
docker logs -f catalog-build        # first lines name the database it writes to
```

When it prints `Database Ready` and no source is reported as not loaded, swap
the files and restart as in A. If a source failed, fix its cause and run the
same command again: loaded sources are skipped.

**C. Build in place.** `rebuild-catalog.sh` upgrades the live file. It is the
least work, but the API reads that file while it changes: stop the API first
(`docker stop astrosolve`, start it again after the build) or accept failed
catalog lookups until the build ends. There is no old file to roll back to.

### Full rebuild from scratch (`--rebuild`)

Only for a deliberate clean wipe (corruption, or to clear stale state). It
**drops all tables up front and re-downloads everything** (including Gaia), so
it is the long build **and** the catalog is empty/incomplete for its whole
duration — meaning a **running API's catalog lookups stay degraded (empty or
erroring) until it finishes**, not just briefly. Pick one:

```bash
# A) Keep the app up (catalog labels degraded during the build), restart after:
/opt/astrosolve/scripts/rebuild-catalog.sh --rebuild
docker logs -f catalog-build
docker restart astrosolve

# B) No degraded responses — full app downtime for the build instead:
docker stop astrosolve
/opt/astrosolve/scripts/rebuild-catalog.sh --rebuild
docker logs -f catalog-build
docker start astrosolve
```

### Why restart the API afterward

The build writes `celestial.sqlite` **in place**; `docker restart astrosolve`
reopens it on a fresh connection, which is the reliable way the running
container picks up the rebuilt catalog (the in-place `DROP`/`CREATE` churns the
schema and row ids, so a clean reopen beats relying on the live connection to
re-sync). The restart takes a few seconds.

> The same first-time and refresh flows are in the setup runbook
> (`scripts/deploy/SERVER-SETUP.md`); this section is the fuller operational
> reference.

## Managing Access Keys

Access keys protect the `/api/v1/solve` endpoint. When enabled, each caller must supply a unique key in the `x-access-key` request header.

### Enabling access control

Pass `SOLVE_API_KEY_REQUIRED=true` when starting the container:

```bash
docker run --rm -p 3000:3000 \
  --name astrosolve \
  -e SOLVE_API_KEY_REQUIRED=true \
  -e ASTROSOLVE_ORIGIN=http://localhost:4200 \
  -v $(pwd)/data/astrometry:/usr/src/app/data/astrometry:ro \
  -v $(pwd)/data/local-catalog:/usr/src/app/data/local-catalog \
  -v $(pwd)/data/uploads:/usr/src/app/data/uploads \
  astrosolve
```

### Managing keys on the server

SSH into the server, then use `docker exec` to run the key-management script inside the running container:

```sh
# Add a key for a user (prints the plain key once — store it securely)
docker exec -it astrosolve node scripts/manage-keys.js add <username>

# Rotate a user's key — invalidates the previous key and prints a new one
docker exec -it astrosolve node scripts/manage-keys.js rotate <username>

# Deactivate a user's key
docker exec -it astrosolve node scripts/manage-keys.js remove <username>

# List all keys and their status (does NOT print the plain keys — by design)
docker exec -it astrosolve node scripts/manage-keys.js list
```

> **Note:** The plain key is shown **once** when added or rotated. Only its SHA-256 hash is stored, so it cannot be recovered later from the database. Store it securely before closing the terminal.

> **Why `list` doesn't show the keys:** the database stores only the SHA-256 hash of each key, not the plain key. This is the same design as password storage — even a leaked DB cannot give an attacker working API keys. If a user has lost their key, use `rotate <username>` to issue them a fresh one without losing their analytics history.

> **Note:** `remove` deactivates the key (marks it inactive in the database). The row is retained for audit purposes. The user will no longer be able to submit solve requests. Use `rotate` instead if you want them to keep using the service with a new credential.

## Viewing Analytics

Solve events are stored in the `solve_events` table of `astrosolve.sqlite`. Use the analytics script via `docker exec` to query them:

```sh
# Aggregate stats — success rate, durations, file sizes, top users (default: last 7 days)
docker exec -it astrosolve node scripts/analytics.js summary
docker exec -it astrosolve node scripts/analytics.js summary --days 30

# Last N events, newest first (default: 20)
docker exec -it astrosolve node scripts/analytics.js recent
docker exec -it astrosolve node scripts/analytics.js recent --limit 50

# Per-user breakdown (default: last 7 days)
docker exec -it astrosolve node scripts/analytics.js by-user
docker exec -it astrosolve node scripts/analytics.js by-user --days 14

# Last N non-success events (default: 20)
docker exec -it astrosolve node scripts/analytics.js failures
docker exec -it astrosolve node scripts/analytics.js failures --limit 50

# Queue saturation stats — rejections, wait times, max depth (default: last 7 days)
docker exec -it astrosolve node scripts/analytics.js queue
docker exec -it astrosolve node scripts/analytics.js queue --days 30

# Dump all rows to CSV
docker exec -it astrosolve node scripts/analytics.js export /tmp/events.csv
docker cp astrosolve:/tmp/events.csv ./events.csv
```
