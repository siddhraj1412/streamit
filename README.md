# Streamit

Run `npm start` with Node 22.13+ including SQLite FTS5. The local .env uses PORT=4381. Set TMDB_API_KEY in the host environment. The app needs a long-running process, persistent writable disk and outbound access for updates. Use one updater per API key. Keep .env, .qa, SQLite files and logs outside the public web root. Only public/ is served.

## Repository layout

| Directory | Contents |
| --- | --- |
| src/ | HTTP server, search, catalog worker and SQLite access |
| public/ | Browser app, styles, icons, policies and offline support |
| seed/ | Starter catalog and highlights |
| scripts/ | Import, indexing, repair and progress tools |
| test/ | Automated correctness tests |
| bench/ | Local benchmarks and live import checks |
| deploy/ | Caddy proxy configuration for Compose |
| docs/ | Deployment instructions, measurements and design research |

Start commands run from the repository root. SQLite files, private settings and scratch files remain local and are ignored by Git.

## Navigation

- /movie/693134 and /tv/1396 are shareable media pages.
- /watch/movie/693134 and /watch/tv/1396/2/2 go directly to the player.
- /#history displays Continue Watching. Play progress, saved titles and selected searches stay in local storage in the current browser. Removing an entry clears its resume point. The player needs to report progress before a card appears.

## Deployment and daily refresh

Deploy package.json, src/, seed/, public/ and scripts/. Use npm start as the service command. A normal Git checkout omits the local databases. For immediate coverage, copy a consistent SQLite backup of media.sqlite, the active title index and .index-current if present. Do not copy a live database without its outstanding WAL changes. A fresh installation with no media database begins with the seed catalog while the worker imports the extended metadata. A missing title database triggers a build before startup. Allow space for two indexes, downloads, temporary build files and the growing media database.

The server checks every minute for the daily 09:00 UTC title refresh. It downloads the [TMDB title exports](https://developer.themoviedb.org/docs/daily-id-exports), builds the alternate index in a child process, then switches the active file. A failed build leaves the previous index serving traffic and the server tries again after an hour. Use a single writer for the database directory. An offline server catches up after startup.

At 09:00 UTC the metadata worker queues the homepage shelves, popular and top-rated lists and selected detail pages. The worker stores summary records and gradually enriches every indexed title. The index scan queues up to 24 movies and 5 shows per refill before pacing TMDB requests. Every 1.46 million titles therefore takes multiple weeks at the configured rate, with new releases and viewer requests getting priority. Full metadata is not promised for every title until that background scan reaches it. It requests credits, trailers, suggestions and up to five seasons with each TV detail request. Additional seasons and stale details are queued on access. The database does not contain full metadata for every title in the search export. Discovery filters use the locally imported catalog. Missing detail pages can initially show a title or summary. Missing seasons offer numbered episodes when counts are known and direct numeric selection otherwise.

The request handler reads locally. The separate worker starts up to five provider calls per second by default, with at most four in flight. TMDB_PER_MINUTE (300) and TMDB_PER_SECOND (5) both constrain the pace, with a hard ceiling of ten starts per second. A provider pause triggers a slower recovery period. [TMDB rate guidance](https://developer.themoviedb.org/docs/rate-limiting) can change. The worker persists the queue and pauses after a 429. Use SYNC=off to disable background jobs, including the daily build. Never run multiple independent workers against the same key. When scaling out, publish read-only catalog snapshots from one updater or use a shared data service. Put TLS, caching and per-client request limits at the edge.

Artwork loads from TMDB, trailers from YouTube, playback from VidRift. Third-party availability and permissions still apply. Check content and data licensing before a public release.

## Verification

Run npm run test:live against a running local server with active imports to check five exact and three partial batches of 1,000 searches. This requires a populated database. Run npm test, npm run test:search, npm run test:load and npm run test:media. Media benchmarks require populated local data. See [performance measurements](docs/PERFORMANCE.md) and [interface review](docs/RESEARCH.md).

## Library and connection features

Run `node scripts/coverage.mjs` to count local titles, credits, trailer references, seasons and episodes. Add `--enqueue` to queue missing seasons. A search hit can belong to the wider title index without a full record. Person profiles group credits by TMDB ID and fall back to name and portrait for older records. The fallback may split a performer if the photo changes or merge namesakes without photos. Earlier imports contain the first twelve billed cast members. New imports retain the available cast, and daily updates revisit older credits in batches.

The hero uses weekly trending titles. Data saver uses smaller images, starts with the hero paused and asks the provider for 480p where supported. The offline page is installed on the first successful visit over HTTPS or localhost. It can show saved titles without a connection. Artwork, YouTube trailer playback and VidRift streams require connectivity.

## One for tonight

Choose a time limit and a mood on Home. The server ranks a rotating shortlist of released movies from the local discovery pool. The browser prefers matches from My List, excludes Continue Watching and locally recorded completions, and avoids repeats until reset or navigation. The finish time assumes immediate playback. The selection stays private to this browser.

Keep one server running for the 09:00 UTC daily refresh and paced import. Missed refreshes are queued on startup. The worker saves progress in media.sqlite, backs off on temporary errors and stops adding new backfill batches when free disk space falls below 5 GiB. BACKFILL=off disables scanning and repairs. Discovery uses up to 50,000 recent indexed details plus summary records to bound memory. The title search index is separate.

See [zero-cost deployment](docs/DEPLOYMENT.md) for the persistent VM setup. Use npm run progress to compare current storage with a linear projection.

## Vercel Hobby

The GitHub deployment uses vercel.json to serve dist/ and api/catalog.js. Run node scripts/build-hosted.mjs to rebuild the static files locally. The hosted front page uses a snapshot. To refresh it from the local library, run node scripts/export-hosted.mjs, review seed/hosted.json and commit that file. Do not commit .env or SQLite files.

Configure TMDB_API_KEY as a private production environment variable in Vercel and redeploy to enable live metadata. Without the key the API uses the smaller snapshot. The SQLite updater and its rate limiter run only on the local installation. Keep the hosted project personal and noncommercial on Hobby. Check the Vercel Usage dashboard because the free limits can interrupt service.
