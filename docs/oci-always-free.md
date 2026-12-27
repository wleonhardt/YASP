# OCI Always Free Deployment

This runbook deploys YASP on Oracle Cloud Infrastructure Always Free in
`us-ashburn-1` as one VM running one Docker container behind Caddy.

It deliberately follows YASP's default runtime model:

```
  Browser
     |
     | HTTPS + WebSocket
     v
  Caddy on OCI VM :443
     |
     | HTTP loopback
     v
  YASP container :3001
     |
     v
  In-process active room state
```

No Redis, database, load balancer, object storage, or Terraform is required.
Rooms are active memory only and are lost when the container restarts.

## Fit and Limits

YASP fits OCI Always Free because the production app is a single Node.js 20
process that serves the Vite-built SPA, Fastify API routes, and Socket.IO from
one port.

Prefer the Always Free Arm shape:

| Resource | Selection |
|---|---|
| Region | `us-ashburn-1` |
| Shape | `VM.Standard.A1.Flex` |
| Size | `1 OCPU`, `2 GB` memory |
| Boot volume | `50 GB` |
| State backend | `memory` |
| Public ingress | `80/tcp`, `443/tcp` |
| Private app port | `127.0.0.1:3001` only |

OCI Always Free currently includes enough Ampere A1 capacity for up to 4 OCPUs
and 24 GB memory monthly, plus 200 GB of combined boot/block volume storage in
the home region. Capacity is not guaranteed at creation time; if A1 launch
returns `out of host capacity`, retry another availability domain or wait.

Fallback when A1 is capacity-blocked:

| Resource | Selection |
|---|---|
| Shape | `VM.Standard.E2.1.Micro` |
| Size | 1 GB memory |
| Image | x86_64 Ubuntu |
| App image | `wleonhardt/yasp:main` |

The micro fallback is also Always Free, but it is much smaller. It is useful for
proving the deployment path and for light traffic. Prefer A1 when OCI capacity
becomes available.

Important limitations:

- Single instance, no high availability.
- No rolling deploys; active rooms disconnect during restart.
- Idle Always Free compute can be reclaimed by Oracle.
- The public Docker Hub image is currently `linux/amd64` only. On A1, build the
  image locally as `linux/arm64` until a multi-arch image is published.
- On E2.1.Micro, use the public Docker Hub image and avoid local builds.

Current OCI deployment:

| Resource | Value |
|---|---|
| Canonical app hostname | `app.yasp.team` |
| Redirect hostnames | `yasp.team`, `www.yasp.team` |
| Management/staging hostname | `oci.yasp.team` |
| Reserved public IP | `157.151.247.245` |
| Shape | `VM.Standard.E2.1.Micro` |
| Instance name | `yasp-oci-free` |

The original ephemeral IP `141.148.18.247` was released after the reserved IP
was attached. DNS should point at `157.151.247.245`.

## Provision OCI

These commands use the `DEFAULT` OCI CLI profile and the root compartment. Set a
different `COMPARTMENT_ID` if you want the resources elsewhere.

```bash
export OCI_CLI_PROFILE=DEFAULT
export OCI_REGION=us-ashburn-1
export COMPARTMENT_ID="$(awk -F= '/^tenancy=/{print $2; exit}' ~/.oci/config)"
```

Pick the first availability domain and restrict SSH to your current public IP.
For a production operator path, OCI Bastion is a good replacement for direct
SSH.

```bash
export AD_NAME="$(oci iam availability-domain list \
  --profile "$OCI_CLI_PROFILE" \
  --compartment-id "$COMPARTMENT_ID" \
  --query 'data[0].name' \
  --raw-output)"

export OPERATOR_CIDR="$(curl -fsS https://ifconfig.me)/32"
export SSH_PUBLIC_KEY_PATH="${SSH_PUBLIC_KEY_PATH:-$HOME/.ssh/id_ed25519.pub}"
test -f "$SSH_PUBLIC_KEY_PATH"
```

Create the network.

```bash
export VCN_ID="$(oci network vcn create \
  --profile "$OCI_CLI_PROFILE" \
  --compartment-id "$COMPARTMENT_ID" \
  --display-name yasp-vcn \
  --dns-label yaspvcn \
  --cidr-block 10.0.0.0/16 \
  --wait-for-state AVAILABLE \
  --query 'data.id' \
  --raw-output)"

export IG_ID="$(oci network internet-gateway create \
  --profile "$OCI_CLI_PROFILE" \
  --compartment-id "$COMPARTMENT_ID" \
  --vcn-id "$VCN_ID" \
  --display-name yasp-igw \
  --is-enabled true \
  --wait-for-state AVAILABLE \
  --query 'data.id' \
  --raw-output)"

export ROUTE_TABLE_ID="$(oci network route-table create \
  --profile "$OCI_CLI_PROFILE" \
  --compartment-id "$COMPARTMENT_ID" \
  --vcn-id "$VCN_ID" \
  --display-name yasp-public-rt \
  --route-rules "[{\"cidrBlock\":\"0.0.0.0/0\",\"networkEntityId\":\"$IG_ID\"}]" \
  --wait-for-state AVAILABLE \
  --query 'data.id' \
  --raw-output)"
```

Create a security list. This opens HTTP/HTTPS to the internet and SSH only to
`$OPERATOR_CIDR`. Port `3001` is intentionally not public.

```bash
export SECURITY_LIST_ID="$(oci network security-list create \
  --profile "$OCI_CLI_PROFILE" \
  --compartment-id "$COMPARTMENT_ID" \
  --vcn-id "$VCN_ID" \
  --display-name yasp-public-sl \
  --ingress-security-rules "[{\"protocol\":\"6\",\"source\":\"$OPERATOR_CIDR\",\"tcpOptions\":{\"destinationPortRange\":{\"min\":22,\"max\":22}}},{\"protocol\":\"6\",\"source\":\"0.0.0.0/0\",\"tcpOptions\":{\"destinationPortRange\":{\"min\":80,\"max\":80}}},{\"protocol\":\"6\",\"source\":\"0.0.0.0/0\",\"tcpOptions\":{\"destinationPortRange\":{\"min\":443,\"max\":443}}}]" \
  --egress-security-rules '[{"protocol":"all","destination":"0.0.0.0/0"}]' \
  --wait-for-state AVAILABLE \
  --query 'data.id' \
  --raw-output)"

export SUBNET_ID="$(oci network subnet create \
  --profile "$OCI_CLI_PROFILE" \
  --compartment-id "$COMPARTMENT_ID" \
  --vcn-id "$VCN_ID" \
  --display-name yasp-public-subnet \
  --dns-label public \
  --cidr-block 10.0.1.0/24 \
  --route-table-id "$ROUTE_TABLE_ID" \
  --security-list-ids "[\"$SECURITY_LIST_ID\"]" \
  --prohibit-public-ip-on-vnic false \
  --wait-for-state AVAILABLE \
  --query 'data.id' \
  --raw-output)"
```

Find an Ubuntu Arm image and launch the A1 instance.

```bash
export IMAGE_ID="$(oci compute image list \
  --profile "$OCI_CLI_PROFILE" \
  --compartment-id "$COMPARTMENT_ID" \
  --shape VM.Standard.A1.Flex \
  --operating-system 'Canonical Ubuntu' \
  --operating-system-version '24.04' \
  --sort-by TIMECREATED \
  --sort-order DESC \
  --query 'data[0].id' \
  --raw-output)"

export INSTANCE_ID="$(oci compute instance launch \
  --profile "$OCI_CLI_PROFILE" \
  --availability-domain "$AD_NAME" \
  --compartment-id "$COMPARTMENT_ID" \
  --display-name yasp-oci-free \
  --shape VM.Standard.A1.Flex \
  --shape-config '{"ocpus":1,"memoryInGBs":2}' \
  --image-id "$IMAGE_ID" \
  --subnet-id "$SUBNET_ID" \
  --assign-public-ip true \
  --ssh-authorized-keys-file "$SSH_PUBLIC_KEY_PATH" \
  --boot-volume-size-in-gbs 50 \
  --wait-for-state RUNNING \
  --query 'data.id' \
  --raw-output)"

export VNIC_ID="$(oci compute instance list-vnics \
  --profile "$OCI_CLI_PROFILE" \
  --instance-id "$INSTANCE_ID" \
  --query 'data[0].id' \
  --raw-output)"

export PUBLIC_IP="$(oci network vnic get \
  --profile "$OCI_CLI_PROFILE" \
  --vnic-id "$VNIC_ID" \
  --query 'data."public-ip"' \
  --raw-output)"

echo "SSH: ssh ubuntu@$PUBLIC_IP"
```

If all A1 availability domains return `out of host capacity`, use the E2 micro
fallback. Check which AD exposes the shape:

```bash
oci iam availability-domain list \
  --profile "$OCI_CLI_PROFILE" \
  --compartment-id "$COMPARTMENT_ID" \
  --output json | jq -r '.data[].name' | while IFS= read -r ad; do
    echo "AD=$ad"
    oci compute shape list \
      --profile "$OCI_CLI_PROFILE" \
      --compartment-id "$COMPARTMENT_ID" \
      --availability-domain "$ad" \
      --output json |
      jq -r '.data[] | select(.shape=="VM.Standard.E2.1.Micro") | .shape'
  done
```

Then launch the micro instance in the AD where the shape is listed:

```bash
export AD_NAME=MsiU:US-ASHBURN-AD-1
export IMAGE_ID="$(oci compute image list \
  --profile "$OCI_CLI_PROFILE" \
  --compartment-id "$COMPARTMENT_ID" \
  --shape VM.Standard.E2.1.Micro \
  --operating-system 'Canonical Ubuntu' \
  --operating-system-version '24.04' \
  --sort-by TIMECREATED \
  --sort-order DESC \
  --query 'data[0].id' \
  --raw-output)"

export INSTANCE_ID="$(oci compute instance launch \
  --profile "$OCI_CLI_PROFILE" \
  --availability-domain "$AD_NAME" \
  --compartment-id "$COMPARTMENT_ID" \
  --display-name yasp-oci-free \
  --shape VM.Standard.E2.1.Micro \
  --image-id "$IMAGE_ID" \
  --subnet-id "$SUBNET_ID" \
  --assign-public-ip true \
  --ssh-authorized-keys-file "$SSH_PUBLIC_KEY_PATH" \
  --boot-volume-size-in-gbs 50 \
  --wait-for-state RUNNING \
  --query 'data.id' \
  --raw-output)"
```

## Bootstrap the VM

SSH to the VM:

```bash
ssh ubuntu@"$PUBLIC_IP"
```

Install Docker, Git, and Caddy.

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl gnupg git docker.io caddy
sudo systemctl enable --now docker caddy
sudo usermod -aG docker ubuntu
```

Open HTTP/HTTPS in the host firewall. OCI Ubuntu images include iptables rules
that accept SSH and reject other inbound traffic, so the OCI security list alone
is not enough.

```bash
sudo tee /etc/systemd/system/yasp-firewall.service >/dev/null <<'EOF'
[Unit]
Description=Open HTTP and HTTPS for YASP
Before=network-online.target docker.service caddy.service
Wants=network-pre.target

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/bin/sh -c "iptables -C INPUT -p tcp --dport 80 -j ACCEPT 2>/dev/null || iptables -I INPUT 5 -p tcp --dport 80 -j ACCEPT"
ExecStart=/bin/sh -c "iptables -C INPUT -p tcp --dport 443 -j ACCEPT 2>/dev/null || iptables -I INPUT 6 -p tcp --dport 443 -j ACCEPT"

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable --now yasp-firewall
```

Log out and back in so the `docker` group applies, then clone and build. Replace
the repository URL if deploying a fork.

```bash
sudo mkdir -p /opt/yasp
sudo chown ubuntu:ubuntu /opt/yasp
git clone https://github.com/wleonhardt/YASP.git /opt/yasp
cd /opt/yasp
docker build -t yasp:oci .
```

On the E2 micro fallback, skip the local build and pull the public x86_64
image:

```bash
sudo docker pull wleonhardt/yasp:main
```

Create the systemd service.

```bash
sudo tee /etc/systemd/system/yasp.service >/dev/null <<'EOF'
[Unit]
Description=YASP Docker container
After=docker.service network-online.target
Wants=docker.service network-online.target

[Service]
Restart=always
RestartSec=5
ExecStartPre=-/usr/bin/docker rm -f yasp
ExecStart=/usr/bin/docker run \
  --name yasp \
  --publish 127.0.0.1:3001:3001 \
  --read-only \
  --tmpfs /tmp:rw,nosuid,nodev,size=64m \
  --cap-drop ALL \
  --security-opt no-new-privileges \
  --pids-limit 256 \
  --memory 512m \
  --memory-swap 512m \
  --cpus 1.0 \
  --env NODE_ENV=production \
  --env PORT=3001 \
  --env YASP_STATE_BACKEND=memory \
  --env YASP_TRUSTED_PROXY_HOPS=1 \
  yasp:oci
ExecStop=-/usr/bin/docker stop yasp

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable --now yasp
curl -fsS http://127.0.0.1:3001/api/health
```

For the E2 micro fallback, use `--cpus 0.5` and
`wleonhardt/yasp:main` in the `ExecStart` command.

Before DNS is ready, expose temporary HTTP by IP through Caddy:

```bash
sudo tee /etc/caddy/Caddyfile >/dev/null <<'EOF'
:80 {
  reverse_proxy 127.0.0.1:3001
}
EOF

sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
curl -fsS http://127.0.0.1/api/health
```

## DNS and HTTPS

Create `A` records for each public hostname pointing to `$PUBLIC_IP`. The
examples below use `app.example.com`; replace them with the real hostnames.

For the current production deployment:

| Host | Type | Value |
|---|---|---|
| `app` | `A` | `157.151.247.245` |
| `@` | `A` | `157.151.247.245` |
| `www` | `A` or `CNAME app.yasp.team` | `157.151.247.245` or `app.yasp.team` |
| `oci` | `A` | `157.151.247.245` |

Configure Caddy for the canonical app hostname plus redirects:

```bash
sudo tee /etc/caddy/Caddyfile >/dev/null <<'EOF'
app.yasp.team {
  reverse_proxy 127.0.0.1:3001
}

yasp.team, www.yasp.team {
  redir https://app.yasp.team{uri} permanent
}

oci.yasp.team {
  reverse_proxy 127.0.0.1:3001
}
EOF

sudo caddy fmt --overwrite /etc/caddy/Caddyfile
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

For a single custom hostname instead:


```bash
export YASP_HOSTNAME=app.example.com

sudo tee /etc/caddy/Caddyfile >/dev/null <<EOF
$YASP_HOSTNAME {
  reverse_proxy 127.0.0.1:3001
}
EOF

sudo caddy fmt --overwrite /etc/caddy/Caddyfile
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

Caddy obtains and renews the Let's Encrypt certificate automatically once DNS
points at the instance and ports 80/443 are reachable.

Verify from your workstation:

```bash
curl -fsS https://app.example.com/api/health
```

Then smoke test in browsers:

1. Create a room.
2. Join from a second browser or private window.
3. Cast votes.
4. Reveal.
5. Reset.
6. Leave.

For a direct Socket.IO probe:

```bash
curl -i -N \
  "https://app.example.com/socket.io/?EIO=4&transport=polling"
```

## GitHub-Driven Deploys

`.github/workflows/deploy-oci.yml` is the only automatic production deployment
workflow. The retired AWS deploy workflow has been removed; the CDK stack
remains available only for intentional manual AWS deployments.

1. `CI` succeeds.
2. `Docker Publish` pushes `wleonhardt/yasp:main`.
3. `Deploy to OCI` resolves the pushed Docker Hub digest.
4. The workflow temporarily opens SSH from the GitHub runner IP in the OCI
   security list.
5. The workflow SSHes to the VM, updates `/usr/local/bin/yasp-run.sh`, restarts
   `yasp`, health-checks, and rolls back on failure.
6. The original OCI ingress rules are restored even if deployment fails.

Set these GitHub environment variables under
`Settings -> Environments -> production -> Environment variables`:

| Variable | Value |
|---|---|
| `OCI_REGION` | `us-ashburn-1` |
| `OCI_HOST` | `oci.yasp.team` |
| `OCI_SSH_USER` | `ubuntu` |
| `OCI_SECURITY_LIST_ID` | OCI security list OCID for the public subnet |
| `DOCKERHUB_IMAGE` | `wleonhardt/yasp` |

Set these GitHub environment secrets:

| Secret | Purpose |
|---|---|
| `OCI_SSH_PRIVATE_KEY` | SSH key accepted by `/home/ubuntu/.ssh/authorized_keys` |
| `OCI_CLI_USER_OCID` | OCI API user OCID |
| `OCI_CLI_TENANCY_OCID` | OCI tenancy OCID |
| `OCI_CLI_FINGERPRINT` | Fingerprint for the OCI API key |
| `OCI_CLI_PRIVATE_KEY` | Private key for the OCI API key |

The OCI API user only needs permission to read/update the deployment security
list. Keep the policy scoped to the deployment compartment; do not grant broad
administrator access for this workflow.

YASP's own deployment uses the OCI user `yasp-github-deploy`. Its group,
`YaspGithubDeploy`, has one policy:

```text
Allow group 'Default'/'YaspGithubDeploy' to {SECURITY_LIST_READ, SECURITY_LIST_UPDATE} in tenancy
```

Its SSH key is the `yasp-github-deploy` line in the VM's `authorized_keys`. To
rotate either key, add the new one, replace the GitHub secret, then remove the
old one.

## Update and Roll Back

Build a new image on the VM:

```bash
cd /opt/yasp
git fetch origin main
git checkout main
git reset --hard origin/main
docker build -t yasp:oci-next .
docker tag yasp:oci yasp:oci-prev || true
docker tag yasp:oci-next yasp:oci
sudo systemctl restart yasp
curl -fsS http://127.0.0.1:3001/api/health
```

Roll back to the previous local image:

```bash
docker tag yasp:oci-prev yasp:oci
sudo systemctl restart yasp
curl -fsS http://127.0.0.1:3001/api/health
```

Reclaim Docker space if the 50 GB boot volume gets tight:

```bash
docker system df
docker container prune -f
docker image prune -af
docker builder prune -af
df -h /
```

## Troubleshooting

Check the service and app logs:

```bash
sudo systemctl status yasp --no-pager
sudo journalctl -u yasp -n 200 --no-pager
sudo docker logs yasp --tail 200
sudo systemctl status caddy --no-pager
sudo journalctl -u caddy -n 200 --no-pager
```

Common failures:

| Symptom | Likely cause | Check |
|---|---|---|
| A1 launch fails | Temporary Always Free capacity shortage | Retry another AD or wait |
| `https://...` does not issue cert | DNS not pointing at VM, or 80/443 blocked | `dig`, OCI security list, Caddy logs |
| `/api/health` works locally but not HTTPS | Caddy or DNS issue | `sudo caddy validate`, Caddy logs |
| App loads but live updates fail | Proxy or WebSocket path issue | Confirm Caddy reverse proxy and browser console |
| Rooms vanish after restart | Expected memory-mode behavior | No action unless Redis profile is intentionally added later |

## Tear Down

Destroy the compute instance first, then the network resources. Keep the
environment variables from the provisioning step or re-export the OCIDs from the
OCI Console.

```bash
oci compute instance terminate \
  --profile "$OCI_CLI_PROFILE" \
  --instance-id "$INSTANCE_ID" \
  --preserve-boot-volume false \
  --force

oci network subnet delete \
  --profile "$OCI_CLI_PROFILE" \
  --subnet-id "$SUBNET_ID" \
  --force

oci network security-list delete \
  --profile "$OCI_CLI_PROFILE" \
  --security-list-id "$SECURITY_LIST_ID" \
  --force

oci network route-table delete \
  --profile "$OCI_CLI_PROFILE" \
  --rt-id "$ROUTE_TABLE_ID" \
  --force

oci network internet-gateway delete \
  --profile "$OCI_CLI_PROFILE" \
  --ig-id "$IG_ID" \
  --force

oci network vcn delete \
  --profile "$OCI_CLI_PROFILE" \
  --vcn-id "$VCN_ID" \
  --force
```
