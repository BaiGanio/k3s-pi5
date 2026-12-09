### Step 0: update the Pi and k3s

Start this phase with a current operating system and k3s release. Updating this
single-node cluster causes a maintenance window: there is no second node on
which workloads can continue while `jupiter` reboots.

#### Record the starting state

Before changing anything, record the versions, free space, and cluster health:

```bash
date --iso-8601=seconds
cat /etc/os-release
uname -a
df -h /
sudo k3s --version
sudo systemctl --failed
sudo kubectl get nodes -o wide
sudo kubectl get pods -A
```

Stop if the node is not `Ready`, the root filesystem is nearly full, or existing
pods are failing for an unexplained reason. Updating is not a repair for an
unknown cluster fault.

#### Update Debian and stable Pi firmware

Refresh the package index, inspect the proposed updates, and perform the normal
same-release upgrade:

```bash
sudo apt update
apt list --upgradable
sudo apt full-upgrade
```

Read the `full-upgrade` summary before accepting it, especially any package
removals. The command intentionally omits `-y`.

APT supplies normal package, kernel, and stable firmware updates. Do not run
`rpi-update` as part of this procedure: it installs experimental or prerelease
kernel and firmware builds and is intended for testing or a specific fix
recommended by Raspberry Pi engineers.

Debian 13 (`trixie`) is already the current major OS generation observed on
`jupiter`. A future major-version migration is a separate project with a tested
backup and clean installation; it is not performed by editing APT sources
during this Keycloak deployment.

Reboot after the package upgrade so the Pi uses the installed kernel and
firmware:

```bash
sudo reboot
```

The SSH session will disconnect. Reconnect, allow k3s a minute to settle, and
verify the host and cluster:

```bash
uname -a
sudo systemctl --failed
sudo systemctl is-active k3s
sudo kubectl wait --for=condition=Ready node/jupiter --timeout=180s
sudo kubectl get pods -A
```

Do not continue to the k3s upgrade unless the service is active, `jupiter` is
`Ready`, and all existing workloads return to `Running` or `Completed`.

#### Check the installed and available k3s releases

Show the installed version and resolve the official release channels without
installing anything:

```bash
sudo k3s --version

curl --fail --silent --show-error \
  --output /dev/null \
  --write-out 'current-minor: %{redirect_url}\n' \
  https://update.k3s.io/v1-release/channels/v1.35

curl --fail --silent --show-error \
  --output /dev/null \
  --write-out 'stable: %{redirect_url}\n' \
  https://update.k3s.io/v1-release/channels/stable
```

At the inventory date, 29 July 2026:

```text
Installed:            v1.35.4+k3s1
Current 1.35 patch:   v1.35.6+k3s1
Stable channel:       v1.36.2+k3s1
```

Release channels move over time. When following this section later, use the
resolved versions and read both intervening release notes. Do not skip a
Kubernetes minor version. The production-oriented `stable` channel is
preferred over `latest`, whose releases have had less community testing.

The `v1.35.6+k3s1` and `v1.36.2+k3s1` releases both upgrade the bundled Traefik
chart to v40 and warn of a provider-name change for ingress-nginx migration.
The current cluster has no Ingress resources, but check that it also has no
custom Traefik chart configuration:

```bash
sudo kubectl --namespace kube-system get helmchartconfig traefik -o yaml
```

`NotFound` is the expected result for an unmodified bundled Traefik
installation. If a resource is returned, review it against the target release
before upgrading.

#### Preserve k3s configuration and datastore

The k3s installation script rewrites its systemd unit and environment file.
Re-running it without the original flags can silently remove those flags.
Inspect the unit before upgrading:

```bash
sudo systemctl cat k3s
sudo ls -l \
  /etc/systemd/system/k3s.service.env \
  /etc/rancher/k3s/config.yaml
```

A missing `config.yaml` is allowed. Inspect an existing environment or
configuration file privately because it may contain a cluster token. Unit
arguments can also contain credentials on other installations. Do not paste
unredacted inspection output into an issue, workflow log, or chat.

The observed node arguments contain only `server`, with no custom server flags.
The commands below therefore retain `server` as the installer argument. If the
private inspection finds additional `INSTALL_K3S_EXEC`, `K3S_...`, or trailing
arguments, preserve them exactly or move them into a reviewed k3s configuration
file before continuing.

A plain single-server k3s installation uses SQLite. Confirm that this cluster
has its SQLite state file:

```bash
sudo test -f /var/lib/rancher/k3s/server/db/state.db \
  && echo 'SQLite datastore detected'
```

Before changing the k3s binary, take a stopped, consistent copy of its datastore
and server token:

```bash
K3S_UPGRADE_BACKUP="/var/lib/rancher/k3s/upgrade-backup-$(date +%Y%m%d-%H%M%S)-v1.35.4"
sudo install -d -m 700 "$K3S_UPGRADE_BACKUP"

sudo systemctl stop k3s
sudo cp -a /var/lib/rancher/k3s/server/db "$K3S_UPGRADE_BACKUP/"
sudo cp -a /var/lib/rancher/k3s/server/token "$K3S_UPGRADE_BACKUP/"
sudo systemctl start k3s

sudo kubectl wait --for=condition=Ready node/jupiter --timeout=180s
unset K3S_UPGRADE_BACKUP
```

If either copy command fails, start k3s again and stop the upgrade. This local
copy supports a version rollback but lives on the same NVMe SSD; it is not
protection against disk loss. Copy it to the separately mounted backup media
from the SD-card backup design without displaying the token.

#### Upgrade one version step at a time

Download the official installer to a file so it can be inspected instead of
piping network content directly into a root shell:

```bash
curl --fail --silent --show-error --location \
  https://get.k3s.io \
  --output /tmp/install-k3s.sh

less /tmp/install-k3s.sh
```

First install the latest patch in the existing Kubernetes minor version:

```bash
sudo kubectl cordon jupiter

sudo env INSTALL_K3S_VERSION='v1.35.6+k3s1' \
  sh /tmp/install-k3s.sh server

sudo kubectl uncordon jupiter
sudo kubectl wait --for=condition=Ready node/jupiter --timeout=180s
sudo k3s --version
sudo kubectl get pods -A
```

Only after that step is healthy, move one minor version to the stable release:

```bash
sudo kubectl cordon jupiter

sudo env INSTALL_K3S_VERSION='v1.36.2+k3s1' \
  sh /tmp/install-k3s.sh server

sudo kubectl uncordon jupiter
sudo kubectl wait --for=condition=Ready node/jupiter --timeout=180s
sudo k3s --version
sudo kubectl get pods -A
```

Do not drain this single node: there is nowhere else to schedule its workloads
or local volumes. Cordoning only prevents new scheduling during the brief k3s
restart. If an installer command fails while the node is cordoned, diagnose the
service and uncordon it after k3s is healthy:

```bash
sudo systemctl status k3s --no-pager --full
sudo journalctl --unit k3s --lines 200 --no-pager
sudo kubectl uncordon jupiter
```

Finish with a complete health check:

```bash
sudo kubectl get nodes -o wide
sudo kubectl get pods -A
sudo kubectl top node
sudo kubectl get storageclass
sudo kubectl get ingressclass
sudo kubectl --namespace kube-system \
  rollout status deployment/traefik --timeout=5m
```

This repository uses manual, pinned k3s upgrades for now. An automatic upgrade
controller would add moving parts and could reboot the only node without a
convenient maintenance window.

The first Raspberry Pi target is a pragmatic homelab deployment with
production-minded boundaries:

- Raspberry Pi 5 with 8 GB RAM and a 512 GB SSD;
- an existing k3s cluster that also runs other applications;
- production-mode Keycloak and PostgreSQL, isolated in a `keycloak` namespace;
- persistent data on the SSD;
- local access initially, with public HTTPS provided by an existing Cloudflare
  Tunnel for `baiganio.io`;
- deployment from GitHub after an ARM64-compatible Keycloak image is ready;
- simple components that are understandable and repairable without adopting a
  full platform stack.

The immediate objective is to make Keycloak work reliably on the Pi. Automated
database backups, rehearsed disaster recovery, automated application smoke
tests, and multi-node database failover are deliberately deferred until the
basic deployment has been observed on the real cluster.

### What "survive" means in the first iteration

The first deployment will be designed to survive:

- Keycloak and PostgreSQL pod replacement;
- container image replacement;
- manifest reapplication;
- a normal Pi or k3s restart, provided the SSD and its persistent volume data
  remain healthy.

That is persistence, not high availability. A normal k3s `local-path` volume is
stored on one node. It does not allow PostgreSQL to continue automatically if
that node or SSD is lost, even when two or three k3s nodes exist.

Surviving permanent node or SSD loss requires either a tested restore from a
separate backup or replicated storage and a highly available PostgreSQL design.
Those add operational complexity and are outside the first iteration. The
README must not claim node-failure survival until it has been implemented and
tested.

### Step 1: inventory the existing cluster

Run these read-only commands from a machine on which `kubectl` already accesses
the Pi cluster:

```bash
kubectl version
kubectl cluster-info
kubectl get nodes -o wide
kubectl get storageclass
kubectl get ingressclass
kubectl get pods -A
kubectl get svc -A
```

On every Pi or other k3s node, run:

```bash
hostname
uname -m
cat /etc/os-release
free -h
lsblk -o NAME,SIZE,TYPE,FSTYPE,MOUNTPOINTS,MODEL
df -h
```

Also report the installed k3s service configuration without exposing its
cluster token:

```bash
sudo k3s --version
sudo systemctl status k3s --no-pager
sudo systemctl status k3s-agent --no-pager
```

It is normal for either `k3s` or `k3s-agent` to be absent on a node. A server
node runs `k3s`; an agent-only node runs `k3s-agent`.

Do not paste kubeconfig files, `/var/lib/rancher/k3s/server/token`, Kubernetes
Secret values, Cloudflare credentials, GitHub tokens, passwords, or private
keys. Node names, resource capacity, Kubernetes versions, storage-class names,
and private LAN addresses are useful. Public addresses may be redacted.



The inventory is a gate. Applying guessed storage or ingress manifests to a
cluster that already hosts applications risks scheduling PostgreSQL onto the
wrong disk or colliding with an existing controller.

### Observed cluster state

The first inventory was captured from `jupiter` on 29 July 2026:

| Property | Observed value |
| --- | --- |
| Nodes | One: `jupiter` |
| Node role | k3s server and Kubernetes control plane |
| Node status | `Ready` |
| Architecture | ARM64 (`aarch64`) |
| Hardware | Raspberry Pi 5, 8 GB RAM |
| Operating system | Debian 13 (`trixie`) |
| Kubernetes | `v1.35.4+k3s1` |
| Container runtime | k3s containerd `2.2.3-k3s1` |
| Node address | `192.168.0.113` |
| Primary storage | 500 GB-class NVMe SSD (`CT500P310SSD8`) |
| Root filesystem | ext4 on the NVMe SSD, approximately 431 GB available |
| Memory at inspection | Approximately 6.8 GiB available; no swap |
| Default storage class | `local-path` |
| Volume binding | `WaitForFirstConsumer` |
| Volume reclaim policy | `Delete` |
| Ingress controller | Bundled Traefik |
| Ingress address | `192.168.0.113`, ports 80 and 443 |
| Other observed workloads | k3s system services and Kubernetes Dashboard |
| Persistent volumes | None at inspection time |
| Kubernetes Ingress resources | None at inspection time |
| Local volume root | `/var/lib/rancher/k3s/storage` on the NVMe root filesystem |
| Cloudflare connector | Host systemd service; installed but disabled and stopped |
| Confirmed Keycloak hostname | `auth.baiganio.io` |
| GitHub repository | Public |
| Custom Keycloak image | None currently |

The k3s server had restarted approximately 40 minutes before this inventory,
while the cluster resources were approximately 80 days old. The reported
system pods were running or had completed successfully. The restart counts by
themselves do not establish an active fault, but they will be considered when
resource limits and probes are chosen.

This is currently a single-node cluster. Adding a second or third node later
will not automatically replicate a `local-path` PostgreSQL volume. For the
first iteration, Keycloak and PostgreSQL will be deliberately scheduled on
`jupiter`, and their persistence will depend on this NVMe SSD.

The `local-path` StorageClass has reclaim policy `Delete`. Deleting its
PersistentVolumeClaim can therefore delete the provisioned database volume.
Normal pod deletion or rollout does not delete the claim. The PostgreSQL
manifest and cleanup instructions will make that distinction explicit.

The non-root `lk` account cannot currently read
`/etc/rancher/k3s/k3s.yaml`, so the successful inventory commands use
`sudo kubectl`. This is acceptable for manual inspection. The future GitHub
runner will not be given the unrestricted k3s administrator kubeconfig; it will
receive a narrowly scoped Kubernetes identity for deployment into the
`keycloak` namespace.

At inspection time the node used approximately 77 millicores and 1.5 GiB of
memory, with no memory, disk, or PID pressure. Kubernetes workloads requested
only 200 millicores and 140 MiB. There is enough measured headroom for the
initial Keycloak and PostgreSQL pair, but both will receive explicit requests
and limits because the node is shared.

### Step 2: inspect placement and routing

Run the following read-only commands on `jupiter`:

```bash
sudo kubectl get node jupiter --show-labels
sudo kubectl describe node jupiter
sudo kubectl top node
sudo kubectl top pods -A
sudo kubectl get pvc,pv -A
sudo kubectl get ingress -A
sudo kubectl --namespace kube-system get configmap local-path-config -o yaml
```
