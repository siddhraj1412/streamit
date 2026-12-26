# Streamit on a zero-dollar budget

## Choose where to run it

The cheapest private option is to keep using npm start locally. Your PC must stay on for imports. Electricity, internet and hardware are yours. Do not expose port 4381 directly to the internet.

For a public pilot, use a single persistent Ubuntu VM if you qualify for [Oracle Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm). Capacity varies by region and idle machines can be reclaimed. [Oracle signup](https://www.oracle.com/cloud/free/faq/) may require card verification and a temporary authorization hold. If a hold or card is impossible, stay local. Never upgrade to Pay As You Go for this setup. Do not use trial-only resources. Stop if the console shows a charge or the free allocation is unavailable.

[Vercel Functions](https://vercel.com/docs/functions/runtimes) have read-only project files and temporary storage. This application needs persistent SQLite writes, a continuously running importer and a daily index build. A static Vercel frontend would still need a separate backend. No host eliminates server work.

## Prepare before sharing

1. Rotate the TMDB key shared in chat. Keep the replacement on the machine running the updater. Review TMDB and playback provider permissions for your use. Only make content available where you have the necessary rights. Update the local-edition notices in public/privacy.html, public/terms.html and public/copyright.html with your actual operator, contact, hosting, logs and retention details.
2. Pick an Always Free eligible Ampere A1 VM in your home region. Use Ubuntu 24.04 ARM64, 2 OCPUs, 12 GB RAM and a 100 GB boot volume if these all fit your unused free allowance. The 200 GB storage allowance includes all boot and block volumes. Verify actual space with df -h after boot. Keep the SSH key private. Allow SSH only from your address. Allow inbound TCP 80 and 443 in the cloud network and host firewall for public access. Leave 3000 and 4381 closed. Start with a public IPv4 address only if included free.
3. Create a free hostname at [Duck DNS](https://www.duckdns.org/) and point it to the VM public IPv4. Check with nslookup. Update the record if the IP changes. [Caddy](https://caddyserver.com/docs/automatic-https) handles HTTPS when public DNS and ports work.
4. Connect using SSH as ubuntu. Follow [Docker Engine for Ubuntu](https://docs.docker.com/engine/install/ubuntu/) including the Compose plugin. Check sudo docker compose version. Run mkdir -p ~/streamit on the VM.

## Copy the application

Run from D:\streamit in PowerShell. Replace the address and key path. Stop the local importer before starting a second copy with the same key. These commands deliberately exclude secrets and live databases.

```powershell
$vm = 'ubuntu@YOUR_VM_IP'
$key = 'C:\path\to\private-key'
scp -i $key -r public scripts package.json *.js catalog.json highlights.json Caddyfile compose.yaml "${vm}:streamit/"
```

To preserve existing progress, stop the local server and all writers first. On a fresh destination only, also transfer the closed database and active title index. If media.sqlite-wal exists, checkpoint it with SQLite or use SQLite backup before copying. Never copy a live database piecemeal.

```powershell
$index = if (Test-Path .index-current) { (Get-Content .index-current -Raw).Trim() } else { 'titles.sqlite' }
if ($index -notin 'titles.sqlite','titles-next.sqlite') { throw 'Unknown index' }
if (Test-Path media.sqlite-wal) { throw 'Use a consistent SQLite backup first' }
scp -i $key media.sqlite "${vm}:streamit/"
scp -i $key $index "${vm}:streamit/titles.sqlite"
```

## Start the server

On the VM as ubuntu, run the following commands. Set APP_UID and APP_GID to the numbers from id if different. Replace the hostname and key in the editor. The directory must be writable by this user.

```sh
cd ~/streamit
id -u
id -g
umask 077
nano .env
```

```dotenv
SITE_HOST=your-name.duckdns.org
TMDB_API_KEY=YOUR_NEW_KEY
APP_UID=1000
APP_GID=1000
BACKFILL=off
TMDB_PER_SECOND=5
TMDB_PER_MINUTE=300
```

```sh
chmod 600 .env
sudo docker compose config --quiet
sudo docker compose up -d
sudo docker compose ps
sudo docker compose logs --tail 30 app
sudo docker compose exec app node scripts/progress.mjs
curl -I https://your-name.duckdns.org/
```

A fresh installation builds the search database before listening. Temporary gateway errors are possible during that build. Check logs if they persist. Verify search, a title, a person, a TV episode, HTTPS and the policy pages. Do not run the burst tests against the public VM.

## Keep load bounded

Compose starts with the bulk scan disabled. Daily updates and requests for missing titles still run. To continue the full import on the VM instead of the PC, set BACKFILL=on in .env and run sudo docker compose up -d app. Use one app replica only. After moving back to local imports, stop the VM updater first. Check disk, bandwidth, account quotas, container logs and docker stats regularly. Disable backfill if storage gets tight. The five GiB scan guard does not limit other writes. Monitor provider responses and lower both rate settings if needed. Keep an offline backup before updates. The bind mount keeps data on the VM across restarts. Losing the VM may lose that data.

This is a small pilot configuration. The proxy supplies TLS and the app caches responses. It does not guarantee public traffic capacity, abuse protection or uninterrupted availability.
