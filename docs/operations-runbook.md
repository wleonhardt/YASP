# Operations Runbook

```
   ___  _ __  ___   _ __ _   _ _ __  __ ___  ___  _  __
  / _ \| '_ \/ __| | '__| | | | '_ \| '_ \ / _ \/ |/ /
 | (_) | |_) \__ \ | |  | |_| | | | | |_) | (_) | / _ \
  \___/| .__/|___/ |_|   \__,_|_| |_|_.__/ \___/|_\___/
       |_|

  Runtime monitoring and recovery for the deployed YASP instance.
  Deliberately small — YASP is intentionally lightweight to operate.
```

> For build/test/deploy automation see [`docs/security-scanning.md`](./security-scanning.md) and [`docs/branch-protection.md`](./branch-protection.md).  
> For scaling posture see [`docs/horizontal-scaling.md`](./horizontal-scaling.md).

---

## What "Operating YASP" Means

The deployed app is ephemeral by design:

```
  No database  →  active room state is in-process memory
                  (or optional Redis — still single-instance)

  No accounts  →  nothing to lock out, nothing to expire

  No history   →  a restart drops active rooms
                  that is a feature, not an outage
```

The operational surface is exactly four things:

```
  1.  Container is running and serving  /api/health
  2.  TLS certificate in front of it is valid
  3.  Realtime endpoint sustains Socket.IO upgrades end-to-end
  4.  Container restarts are rare and recoverable
```

Anything beyond this list is product work, not ops work.

---

## Deploying round revisions

Deploy the client and server in the same release. Older open tabs must reload
to send the current `roundRevision` with votes, round changes and timer
commands. A `STALE_ROUND` response rejects the action. Check the displayed
story and current vote before trying again. Avoid deployments during active
meetings because a restart in memory mode clears rooms.

To verify the rollout, create a test room, invite a second browser profile,
vote in both, start a timer and reveal early. Advance the round. The next
round must start with no votes and a stopped timer. See
[ADR 0007](../plans/decisions/0007-round-revisions-and-reveal-snapshots.md).

## ❤️ Health Endpoint

```
GET /api/health  →  { "ok": true, "uptime": 1234.5, ... }
```

This is what every deploy uses to gate rollouts, what the Dockerfile
`HEALTHCHECK` polls, and what an external uptime monitor should hit.

Keep polling intervals gentle — **60 seconds is plenty**. The monitor is
not the SLO; the user-facing realtime path is.

---

## 📡 Uptime Monitoring

Pick **exactly one** external monitor. The endpoint is public, so the
cheapest option is fine.

| Option | Notes |
|---|---|
| [healthchecks.io](https://healthchecks.io/) | Free · ping check against `https://app.yasp.team/api/health` |
| [Upptime](https://upptime.js.org/) | Self-hosted · one GitHub workflow · status page included |
| External cron probe | Any lightweight runner that can hit the public health URL |

Whichever you pick:

- Alert on **> 5 minutes** of missed health, not a single failure
- Alert to a channel a maintainer actually reads
- Include a link back to this runbook in the alert body

Do **not** layer multiple uptime providers — signal-to-noise falls fast.

---

## 🔐 TLS / Certificate Awareness

The hosted instance fronts the OCI VM with Caddy. Caddy obtains and renews
Let's Encrypt certificates automatically as long as DNS points at the VM and
ports `80` / `443` stay reachable.

**What to actually watch:**

- `systemctl status caddy` on the OCI VM.
- `journalctl -u caddy -n 200 --no-pager` after DNS or hostname changes.
- 30-day external expiry probe. Alert at **< 21 days** so there is real time
  to fix DNS, firewall, or ACME reachability.

---

## 🐳 Container Restart & Crash Visibility

The OCI deployment runs the container under `systemctl yasp` and proxies public
traffic through `caddy`. Logs live in the VM journal and Docker.

**Useful one-liners on the OCI host:**

```bash
ssh ubuntu@oci.yasp.team
sudo systemctl status yasp caddy --no-pager
sudo journalctl -u yasp -n 200 --no-pager
sudo journalctl -u caddy -n 200 --no-pager
sudo docker logs yasp --tail 200
```

**Symptom → likely cause → action:**

| Symptom | Likely cause | Action |
|---|---|---|
| `systemctl status yasp` showing `failed` for > 1 restart | Unhealthy image or startup crash | `docker logs yasp --tail 500` + check last deploy workflow run |
| Repeated restart cycles in `journalctl` | OOM (container capped at 512 MiB) or unhealthy image | Check `docker stats`, review image change |
| `no space left on device` during deploy | Docker storage full on the VM | Reclaim space (see below) |
| Successful deploy but unhealthy app | New image bad | Deploy workflow auto-rolls back — if rollback also failed, workflow exits red |

**Reclaim Docker space:**

```bash
sudo docker system df
sudo docker container prune -f
sudo docker image prune -af
sudo docker builder prune -af
sudo docker volume prune -f
df -h / /var/lib/docker || df -h /
```

The deploy workflow logs `df -h` / `docker system df` and prunes automatically
before pulls and before rollback. Manual reclaim is only needed if an older
deploy hit this before that fix landed.

There is no managed alerting today — the deploy workflow's red run in
GitHub Actions is the primary incident signal. To add push alerts, run one
external monitor against `/api/health` and route failures to the maintainer
channel.

---

## 🔁 Realtime Connection Failures

YASP exposes per-tab connection diagnostics in the client UI. Operators do
not have a server-side dashboard for WebSocket upgrade failures — adding
analytics would contradict the ephemeral / no-history product boundary.

**What is feasible without changing that boundary:**

- **Synthetic Socket.IO probe:** have the uptime monitor perform a WebSocket
  upgrade against `wss://app.yasp.team/socket.io/?EIO=4&transport=websocket`
  and assert a `0{` handshake frame. Alert on sustained failure (≥ 10 min) only.
- **Browser-side diagnostics for support:** ask reporting users to copy the
  `Connection details` panel from the recovery notice. That panel avoids
  sensitive data and is exactly what triage needs.

**If the synthetic probe red-lines while `/api/health` is green:**

```
  Likely causes:
  ├── Caddy reverse proxy not running
  ├── OCI security list or host firewall blocking 443
  └── DNS still pointing at the retired AWS/old OCI address

  → Check Caddy logs, DNS, and the latest OCI deploy workflow first.
```

---

## 🚑 Recovery Playbook

### OCI path

```
  1.  Re-run the latest successful "Deploy to OCI" workflow from the
      Actions tab. This resolves the Docker Hub digest again, restarts
      the systemd unit over SSH, and rolls back if health fails.

  2.  If the VM is reachable but the app is unhealthy:
      SSH to  ubuntu@oci.yasp.team  and inspect  yasp  /  caddy
      systemd status plus recent journals.

  3.  If the OCI instance itself is gone:
      Recreate it from  docs/oci-always-free.md  and point DNS at the
      reserved public IP.
      Active rooms are lost; that is expected.

  4.  During an outage, users may still have the app shell in their browser
      cache but realtime will fail. The client's recovery UX (Retry,
      compatibility mode, diagnostics) surfaces this.
```

### Plain Docker path

```bash
docker pull wleonhardt/yasp:main
docker stop yasp || true
docker rm yasp   || true
docker run -d --restart unless-stopped --name yasp -p 3001:3001 wleonhardt/yasp:main
curl -fsS http://127.0.0.1:3001/api/health
```

---

## 📓 Maintenance Log

Operational events worth recording (cert rotations, capacity changes,
incident postmortems) belong as dated bullets in
[`plans/next-up.md`](../plans/next-up.md) under `## Done`. There is no
separate ops log — the planning queue is the timeline.
