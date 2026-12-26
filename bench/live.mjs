// Share up to 1,000 keep-alive sockets across rounds to avoid exhausting
// ephemeral ports on the load generator. Each batch still submits 1,000 GETs.
process.argv.push('--live','--repeat')
await import('./search.mjs')
