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




## Local retest with expanded discovery

With the importer running separately, nine tests passed. Each benchmark used 1,000 distinct requests and a test server with provider access mocked. Successful runs recorded zero upstream requests from the serving process. The importer has its own network traffic.

| Workload | HTTP successes | p95 ms |
| --- | ---: | ---: |
| Exact title searches | 1000 | 2616 |
| Fully populated movies | 1000 | 2289 |
| Populated seasons | 1000 | 1039 |
| Discovery | 1000 | 2492 |

Discovery returned 797 populated pages, 125 with no matching records and 78 beyond the last page. The benchmark includes genre IDs from both media types. Earlier attempts of both search and media had a loopback connection refusal. These results reflect successful reruns and do not guarantee burst capacity or playback performance.

## Five consecutive 1,000-request bursts per workload

Run npm run test:bursts. Each round starts fresh test servers with the importer disabled. Search, movie and season IDs change between rounds. Discovery repeats the same 1,000 distinct filter/page combinations to compare like with like. Each batch submits 1,000 requests together with a 1,000-socket limit. There are no application retries. Movie and season benchmarks require a populated database. Run while imports are paused for stable offsets.

Before moving catalog work off the HTTP thread, one of three baseline media runs reset a connection. The new server handles SQLite and gzip on a separate thread, requests a larger listen backlog, bounds pending API work and keeps idle connections open for 30 seconds.

All 20,000 local HTTP requests passed their assertions, with zero upstream calls. The table reports p95 completion time in milliseconds.

| Round | Search | Movies | Seasons | Discovery |
| --- | ---: | ---: | ---: | ---: |
| 1 | 2188 | 2372 | 770 | 1426 |
| 2 | 11277 | 4907 | 1204 | 1786 |
| 3 | 3374 | 3371 | 1014 | 1571 |
| 4 | 3566 | 1947 | 1169 | 1891 |
| 5 | 3137 | 2606 | 1057 | 1907 |

Each discovery round returned 800 populated pages, 125 filters with no matches and 75 pages past the end. Peak sampled server RSS was 245 MiB. These measurements cover the local API, excluding video, artwork, proxy and public internet traffic. They supersede the earlier single-run numbers.

## Search snapshot retest

A persistent read transaction now holds the active read-only index until daily rotation. In-process time for 5,000 lookups fell from 7.93 s to 0.45 s in the local profiling sample. Separate HTTP tests with cold server processes used BURST_INDEX 0 through 4 for exact and 0 through 2 for partial. Each round ran 1,000 distinct inputs against the active index. The earlier five-round table used a previous daily index.

| Query | p95 milliseconds by round | HTTP successes | Expected title on first page |
| --- | --- | ---: | ---: |
| Exact | 1695, 1079, 1368, 1069, 1090 | 5000 | 5000 |
| Partial | 1640, 1762, 1642 | 3000 | 2560 |

All results were nonempty. Zero upstream lookups. Partial queries can match multiple titles. These are local API measurements with the sync worker disabled.

## Search while importing live metadata

Run npm run test:live with the local server running and one active importer. The worker was limited to five request starts per second, with four concurrent provider requests maximum. Each round issued 1,000 distinct queries without retries. The same local server stayed up through the test. Each client measured new movie and TV detail rows written during its burst using SQLite row IDs. These counts are separate from HTTP requests and exclude season and summary rows.

| Query | Round | Successes | p95 ms | Title writes |
| --- | ---: | ---: | ---: | ---: |
| Exact | 1 | 1000 | 2071 | 10 |
| Exact | 2 | 1000 | 1729 | 7 |
| Exact | 3 | 1000 | 1451 | 7 |
| Exact | 4 | 1000 | 1425 | 4 |
| Exact | 5 | 1000 | 2288 | 10 |
| Partial | 1 | 1000 | 3460 | 14 |
| Partial | 2 | 1000 | 3040 | 6 |
| Partial | 3 | 1000 | 3518 | 15 |

All responses had results. All 5,000 exact queries and 2,560 of 3,000 partial queries returned the selected title on the first page. No provider pause was active at the end of any round. Measurements are local and do not guarantee sustained import throughput or public capacity.

## Live search with the 10 starts per second ceiling

The importer reached a rolling one-second peak of 10. Over the first 146 seconds of the final worker run, 660 requests started and 641 completed with HTTP 200. The others were still outstanding. There were no observed 429 responses or network errors in that interval. The average was about 4.5 starts per second. Provider latency and the 20-request concurrency cap limit sustained throughput.

Three complete live suites used the same five exact and three partial query sets per suite. Each batch issued 1,000 concurrent searches without retries. The client reused up to 1,000 keep-alive sockets across batches in a suite. The first batch includes connection setup. Later batches benefit from connection reuse.

| Completed suite | Nonempty responses | Exact p95 range (ms) | Partial p95 range (ms) | Concurrent title writes |
| --- | ---: | ---: | ---: | ---: |
| 1 | 8000 | 290 to 1141 | 707 to 866 | 24 |
| 2 | 8000 | 249 to 999 | 573 to 691 | 6 |
| 3 | 8000 | 178 to 2141 | 554 to 687 | 4 |

Every exact query returned the selected title. Each suite returned the selected title for 2,560 of 3,000 partial inputs on the first page. The database can finish a write between fast bursts. Import activity is checked separately across each exact and partial group. One further attempt passed all exact searches but stopped because no title write overlapped that group. Earlier attempts included a Windows client port collision with fresh sockets and a per-round write assertion that failed during a short burst. These attempts are excluded from the completed suites. Run npm run test:live with the importer enabled and check npm run progress for the latest worker counters.

Extended observation changed the recommendation. At 241 seconds the worker had started 735 requests, received 714 HTTP 200 responses and logged 20 network errors, mostly timeouts. One request was outstanding. No HTTP 429 occurred. The worker paused and resumed at reduced speed. The cause of the timeouts is uncertain. Keep the five-per-second default with four requests in flight. Higher rates are opt-in, with at most eight outstanding instead of the twenty used in the stress test.
