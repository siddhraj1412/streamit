# Local media pages and discovery

Windows, Node 26.8.1, one local server and a separate HTTP client. Each group launched 1,000 requests at once with a 1,000-socket agent. The benchmark reads actual SQLite data and disables the background updater. It counts fetch calls within the request server. Production background imports are separate and still use TMDB quota.

| Workload | Distinct paths | Successful HTTP responses | p95 | Direct TMDB calls |
|---|---:|---:|---:|---:|
| Movie details | 1,000 | 1,000 | 1,999 ms | 0 |
| TV seasons | 1,000 | 1,000 | 1,593 ms | 0 |
| Discovery filters and pages | 1,000 | 1,000 | 1,695 ms | 0 |

The test selects 1,000 distinct enriched movies. Every response must match its ID, have a title, overview, release date, runtime, director, genre, both artwork paths, named cast and a trailer ID, and pass without a pending flag. This checks metadata only. YouTube availability and image delivery are separate. Season inputs were 1,000 different locally populated seasons, not 1,000 shows. All lists were nonempty. Discovery used synthetic combinations of format, rating, genre, sorting and pagination. 748 pages returned titles. 252 returned empty arrays, including out-of-range pages and combinations without matches. Server RSS at the end was 262 MiB. The test does not measure internet bandwidth, playback or production host capacity.

A separate 10,000-request warm homepage test at concurrency 200 returned 6,355 requests per second and 46.6 ms p95. Run npm run test:media and npm run test:load to repeat. The test suite simulates a provider 429 against an isolated temporary worker database. The search measurements below were taken before the media pages were added.

# Local search benchmark

The search endpoint uses a read-only SQLite index of 1,464,021 TMDB IDs. It never forwards a query to TMDB. A miss returns an empty result page. Movie details, TV seasons and Discover now use the separate local media store described above.

| 1,000 simultaneous HTTP requests | HTTP 200 | Nonempty | Intended ID in first 20 | Upstream requests | p95 | Server RSS at end |
|---|---:|---:|---:|---:|---:|---:|
| Distinct full movie titles | 1,000 | 1,000 | 1,000 | 0 | 2.67 s | 130 MiB |
| Distinct partial movie titles | 1,000 | 1,000 | 922 | 0 | 5.35 s | 167 MiB |

The client launched all requests together with up to 1,000 sockets, checked returned IDs and counted outbound fetches in a separate server process. Each run used a fresh process and the real local database. Run `npm run test:search` and `node bench/search.mjs --partial` to repeat. The sample takes distinct names in popularity order, with partial input cut to roughly 70% of the normalized title. Broad prefixes are ambiguous. The test measures a single local burst, not sustained throughput or a guarantee for the deployment host. Allow memory headroom beyond measured RSS and serve the database from local storage.

The previous 500-query overload case also returned 500 successful responses and used zero provider calls after the change. Run `npm test` for Unicode, media filters, pagination and upstream cache controls. Run `npm run test:load` for the mixed HTTP test.



