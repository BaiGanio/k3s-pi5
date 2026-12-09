// modules/k3s-pi5/keycloak-prep.js
// Prepare the Pi 5 + k3s cluster for Keycloak: update, back up, inventory.
// Source: the first iteration of the Keycloak-on-k3s guide (K3SPI5.md in
// BaiGanio/keycloak). Observed values are from 29 July 2026 on node "jupiter".
// This module stops BEFORE the Keycloak manifests; those live in that repo.

window.pageBlocks = [

  // ── Intro ────────────────────────────────────────────────────────────────

  {
    type: 'prose',
    title: 'Keycloak on the Pi: Prepare the Cluster',
    content: "\n      <p>\n        <strong>Keycloak is the login server.</strong> It signs users in for\n        <code>auth.baiganio.io</code>, BGAPI and Aperio. Before it goes on the Pi,\n        the Pi must be current, backed up and measured. This module is that\n        preparation: <strong>update → back up → inventory</strong>.\n      </p>\n      <h4>The target</h4>\n      <ul>\n        <li>Raspberry Pi 5, 8 GB RAM, 512 GB NVMe SSD, one node (<code>jupiter</code>).</li>\n        <li>An existing k3s cluster that also runs other apps.</li>\n        <li>Production-mode Keycloak and PostgreSQL in their own <code>keycloak</code> namespace.</li>\n        <li>Data on the SSD. Local access first; public HTTPS later through the existing Cloudflare Tunnel for <code>baiganio.io</code>.</li>\n        <li>Simple parts you can understand and repair. No full platform stack.</li>\n      </ul>\n      <h4>What \"survive\" means</h4>\n      <p>\n        The first deployment survives pod replacement, image replacement,\n        manifest re-apply, and a normal Pi or k3s restart (if the SSD and its\n        volume are healthy). That is <strong>persistence, not high availability</strong>.\n        A <code>local-path</code> volume lives on one node. Losing the node or SSD\n        needs a tested restore from a separate backup, or replicated storage.\n        Do not claim node-failure survival until it is built and tested.\n      </p>\n    ",
  },

  {
    type: 'note',
    variant: 'warning',
    content: "\n      <strong>This is a maintenance window.</strong> Updating a single-node\n      cluster stops every workload while <code>jupiter</code> reboots. There is\n      no second node. Pick a quiet time and tell anyone who uses the apps.\n    ",
  },

  // ── Step 0 ───────────────────────────────────────────────────────────────

  {
    type: 'commands',
    section: "keycloak-prep-update",
    sectionTitle: "Keycloak prep · Step 0 — Update the Pi and k3s",
    items: [
      {
        id: 740,
        commandTitle: "Record the starting state",
        command: "sudo kubectl get nodes -o wide",
        searchTerms: "baseline versions disk space os-release uname k3s version systemctl failed nodes pods before upgrade",
        description: "Write down what the machine looks like <b>before</b> you change it. If something breaks later, this is your proof of what was normal. Stop if the node is not <code>Ready</code>, the disk is nearly full, or pods already fail for no known reason. An update is not a repair for an unknown fault.",
        parts: [
          { text: "date --iso-8601=seconds", explanation: "time stamp for your notes" },
          { text: "cat /etc/os-release", explanation: "the Debian release (expect 13, trixie)" },
          { text: "df -h /", explanation: "free space on the root disk" },
          { text: "sudo k3s --version", explanation: "installed k3s version" },
          { text: "sudo systemctl --failed", explanation: "services that are already broken" },
          { text: "kubectl get nodes -o wide / get pods -A", explanation: "node and pod health" },
        ],
        example: "date --iso-8601=seconds\n# 2026-07-29T09:41:07+03:00\ncat /etc/os-release | head -3\n# PRETTY_NAME=\"Debian GNU/Linux 13 (trixie)\"\nsudo k3s --version\n# k3s version v1.35.4+k3s1 (…)\nsudo kubectl get nodes -o wide\n# NAME      STATUS   ROLES                  AGE   VERSION        INTERNAL-IP\n# jupiter   Ready    control-plane,master   80d   v1.35.4+k3s1   192.168.0.113",
        why: "This is a one-node cluster. An update means downtime: there is no second node to carry the pods. You must know the cluster was healthy before you started, or you cannot tell whether you broke it.",
      },
      {
        id: 741,
        commandTitle: "Update Debian and stable Pi firmware",
        command: "sudo apt full-upgrade",
        searchTerms: "apt update full-upgrade reboot firmware kernel rpi-update debian trixie",
        description: "Refresh the package list, read what will change, then upgrade. Read the <code>full-upgrade</code> summary before you accept it, especially any <b>removed</b> packages. The command has no <code>-y</code> on purpose. Reboot after, so the Pi runs the new kernel and firmware.",
        parts: [
          { text: "apt update", explanation: "refresh the package index" },
          { text: "apt list --upgradable", explanation: "preview the changes" },
          { text: "apt full-upgrade", explanation: "upgrade, and allow adding or removing packages when needed" },
          { text: "no -y", explanation: "you must read the summary and answer yourself" },
          { text: "rpi-update (do NOT run)", explanation: "installs experimental firmware for testing only" },
          { text: "sudo reboot", explanation: "load the new kernel; SSH will drop" },
        ],
        example: "sudo apt update\napt list --upgradable\nsudo apt full-upgrade\n# … The following packages will be upgraded: … 0 to remove …\n# Do you want to continue? [Y/n]\nsudo reboot\n\n# After reconnecting (wait about a minute for k3s):\nuname -a\nsudo systemctl --failed\nsudo systemctl is-active k3s\n# active\nsudo kubectl wait --for=condition=Ready node/jupiter --timeout=180s\n# node/jupiter condition met\nsudo kubectl get pods -A",
        why: "APT gives you the tested kernel and stable firmware. rpi-update gives you the newest, untested ones. A major Debian upgrade (13 to a later release) is a separate project with a tested backup and a clean install — never done by editing APT sources during this work. Do not go on until k3s is active, the node is Ready, and every pod is Running or Completed.",
      },
      {
        id: 742,
        commandTitle: "Check the installed and available k3s releases",
        command: "curl --fail --silent --show-error --output /dev/null --write-out 'stable: %{redirect_url}\\n' https://update.k3s.io/v1-release/channels/stable",
        searchTerms: "k3s release channel stable version update.k3s.io v1.35 v1.36 redirect_url",
        description: "Ask the official release service which version each channel points to. Nothing is installed. Channels move over time, so use the versions you get today and read the release notes for each step. <b>Never skip a Kubernetes minor version.</b>",
        parts: [
          { text: "--fail", explanation: "exit non-zero on an HTTP error instead of printing the error page" },
          { text: "--silent --show-error", explanation: "no progress bar, but still show real errors" },
          { text: "--output /dev/null", explanation: "throw away the body; only the redirect matters" },
          { text: "--write-out '%{redirect_url}'", explanation: "print where the channel redirects: the version" },
          { text: "channels/v1.35", explanation: "the newest patch of your current minor" },
          { text: "channels/stable", explanation: "the production-oriented release" },
        ],
        example: "sudo k3s --version\ncurl --fail --silent --show-error --output /dev/null \\\n  --write-out 'current-minor: %{redirect_url}\\n' \\\n  https://update.k3s.io/v1-release/channels/v1.35\ncurl --fail --silent --show-error --output /dev/null \\\n  --write-out 'stable: %{redirect_url}\\n' \\\n  https://update.k3s.io/v1-release/channels/stable\n\n# On 29 July 2026:\n# Installed:            v1.35.4+k3s1\n# Current 1.35 patch:   v1.35.6+k3s1\n# Stable channel:       v1.36.2+k3s1\n\n# Both newer releases upgrade the bundled Traefik chart to v40.\n# Check you have no custom Traefik chart config:\nsudo kubectl --namespace kube-system get helmchartconfig traefik -o yaml\n# NotFound is the expected result for an unmodified Traefik.",
        why: "The path is installed → latest patch of the same minor → next minor. Kubernetes supports upgrades one minor version at a time. Jumping two can break the API objects in a cluster that holds data. Prefer the stable channel over latest: latest has had less community testing. The v1.35.6 and v1.36.2 releases both move Traefik to chart v40 and warn about a provider-name change for ingress-nginx migration. This cluster had no Ingress resources. If the helmchartconfig command returns a resource instead of NotFound, review it against the target release before you upgrade.",
      },
      {
        id: 743,
        commandTitle: "Preserve the k3s configuration and datastore",
        command: "sudo systemctl cat k3s",
        searchTerms: "k3s systemd unit config.yaml sqlite state.db token backup install script flags INSTALL_K3S_EXEC",
        description: "The k3s install script <b>rewrites</b> its systemd unit. Run again without the old flags, it silently drops them. So read the unit first. Then take a stopped, consistent copy of the SQLite datastore and the server token. Inspect these files in private: they may hold a cluster token. Never paste them into an issue, log or chat.",
        parts: [
          { text: "systemctl cat k3s", explanation: "show the unit file, including its arguments" },
          { text: "test -f …/db/state.db", explanation: "a plain single-server k3s uses SQLite; this proves it" },
          { text: "install -d -m 700", explanation: "backup folder only root can read" },
          { text: "systemctl stop k3s", explanation: "stop writes so the copy is consistent" },
          { text: "cp -a …/server/db and …/server/token", explanation: "copy database and token, keeping modes" },
          { text: "systemctl start k3s", explanation: "bring the cluster back" },
        ],
        example: "sudo systemctl cat k3s\nsudo ls -l /etc/systemd/system/k3s.service.env /etc/rancher/k3s/config.yaml\nsudo test -f /var/lib/rancher/k3s/server/db/state.db && echo 'SQLite datastore detected'\n\nK3S_UPGRADE_BACKUP=\"/var/lib/rancher/k3s/upgrade-backup-$(date +%Y%m%d-%H%M%S)-v1.35.4\"\nsudo install -d -m 700 \"$K3S_UPGRADE_BACKUP\"\nsudo systemctl stop k3s\nsudo cp -a /var/lib/rancher/k3s/server/db \"$K3S_UPGRADE_BACKUP/\"\nsudo cp -a /var/lib/rancher/k3s/server/token \"$K3S_UPGRADE_BACKUP/\"\nsudo systemctl start k3s\nsudo kubectl wait --for=condition=Ready node/jupiter --timeout=180s\nunset K3S_UPGRADE_BACKUP",
        why: "This copy lets you roll back a version. It sits on the same NVMe disk, so it does NOT protect you from losing the disk. Copy it to the separate backup media. If either copy command fails, start k3s again and stop the upgrade. A missing config.yaml is fine.",
      },
      {
        id: 744,
        commandTitle: "Upgrade k3s one version step at a time",
        command: "sudo env INSTALL_K3S_VERSION='v1.35.6+k3s1' sh /tmp/install-k3s.sh server",
        searchTerms: "k3s upgrade install script cordon uncordon INSTALL_K3S_VERSION patch minor stable drain",
        description: "Download the installer to a <b>file</b> and read it. Do not pipe it into a root shell. First install the latest patch of your minor. When that is healthy, move one minor to the stable release. <code>cordon</code> blocks new pods during the restart. Do <b>not</b> <code>drain</code>: with one node, the pods have nowhere to go.",
        parts: [
          { text: "curl --location --output /tmp/install-k3s.sh", explanation: "save the installer; --location follows redirects" },
          { text: "less /tmp/install-k3s.sh", explanation: "read it before running as root" },
          { text: "kubectl cordon jupiter", explanation: "mark the node unschedulable" },
          { text: "INSTALL_K3S_VERSION=…", explanation: "pin the exact version" },
          { text: "server", explanation: "keep the installer argument the node already uses" },
          { text: "kubectl uncordon jupiter", explanation: "allow scheduling again" },
        ],
        example: "curl --fail --silent --show-error --location https://get.k3s.io --output /tmp/install-k3s.sh\nless /tmp/install-k3s.sh\n\nsudo kubectl cordon jupiter\nsudo env INSTALL_K3S_VERSION='v1.35.6+k3s1' sh /tmp/install-k3s.sh server\nsudo kubectl uncordon jupiter\nsudo kubectl wait --for=condition=Ready node/jupiter --timeout=180s\nsudo k3s --version\n# k3s version v1.35.6+k3s1\n\n# Only when that is healthy, repeat with v1.36.2+k3s1.\n\n# If the installer fails while cordoned:\nsudo systemctl status k3s --no-pager --full\nsudo journalctl --unit k3s --lines 200 --no-pager\nsudo kubectl uncordon jupiter",
        why: "Pinned, manual upgrades keep you in control. An automatic upgrade controller could reboot the only node at a bad time. Finish with a full health check: nodes, pods, `kubectl top node`, storage class, ingress class, and `rollout status deployment/traefik`.",
      },
    ],
  },

  // ── Step 1–2 ─────────────────────────────────────────────────────────────

  {
    type: 'commands',
    section: "keycloak-prep-inventory",
    sectionTitle: "Keycloak prep · Steps 1–2 — Inventory the cluster",
    items: [
      {
        id: 745,
        commandTitle: "Inventory the cluster (read-only)",
        command: "kubectl get pods -A",
        searchTerms: "inventory kubectl version cluster-info nodes storageclass ingressclass pods svc gate",
        description: "Look before you build. These commands only <b>read</b>. Run them from a machine that already reaches the cluster. The inventory is a gate: applying guessed storage or ingress manifests to a cluster that already hosts apps can put PostgreSQL on the wrong disk or clash with an existing controller.",
        parts: [
          { text: "kubectl version / cluster-info", explanation: "client and server versions; API address" },
          { text: "get nodes -o wide", explanation: "node names, versions, addresses" },
          { text: "get storageclass", explanation: "which volumes exist, and the reclaim policy" },
          { text: "get ingressclass", explanation: "which ingress controller owns the routes" },
          { text: "get pods -A / get svc -A", explanation: "what is running, in every namespace" },
        ],
        example: "kubectl get nodes -o wide\nkubectl get storageclass\n# NAME                   PROVISIONER             RECLAIMPOLICY   VOLUMEBINDINGMODE\n# local-path (default)   rancher.io/local-path   Delete          WaitForFirstConsumer\nkubectl get ingressclass\n# NAME      CONTROLLER                      \n# traefik   traefik.io/ingress-controller\nkubectl get pods -A\nkubectl get svc -A\n\n# Never paste kubeconfig files, the k3s token, Secret values, Cloudflare\n# credentials, GitHub tokens, passwords or private keys.",
        why: "Node names, capacity, versions, storage-class names and private LAN addresses are safe to share. Public addresses should be redacted. A secret in a public repo is burned the moment it is pushed.",
      },
      {
        id: 746,
        commandTitle: "Inventory each node",
        command: "lsblk -o NAME,SIZE,TYPE,FSTYPE,MOUNTPOINTS,MODEL",
        searchTerms: "node hostname uname arch aarch64 os-release free lsblk df k3s service k3s-agent",
        description: "Run these on every Pi or k3s node. The host facts decide what image you may run (ARM64) and where data may live (which disk).",
        parts: [
          { text: "uname -m", explanation: "CPU architecture; aarch64 means ARM64" },
          { text: "free -h", explanation: "memory; this setup has no swap" },
          { text: "lsblk -o …", explanation: "disks, partitions, filesystems, model" },
          { text: "df -h", explanation: "free space per mount" },
          { text: "systemctl status k3s / k3s-agent", explanation: "a server node runs k3s; an agent-only node runs k3s-agent. One missing is normal" },
        ],
        example: "hostname\n# jupiter\nuname -m\n# aarch64\nfree -h\n#               total   used   free  available\n# Mem:          7.9Gi  1.1Gi  5.8Gi     6.8Gi\n# Swap:            0B     0B     0B\nlsblk -o NAME,SIZE,TYPE,FSTYPE,MOUNTPOINTS,MODEL\n# nvme0n1  465.8G disk            CT500P310SSD8\n# └─nvme0n1p2 …   part ext4  /\nsudo k3s --version\nsudo systemctl status k3s --no-pager",
        why: "Keycloak's image must exist for linux/arm64, and PostgreSQL must land on the NVMe disk. Both facts come from this output, not from guessing.",
      },
      {
        id: 747,
        commandTitle: "Inspect placement and routing",
        command: "sudo kubectl get pvc,pv -A",
        searchTerms: "placement routing node labels describe top pvc pv ingress local-path-config storage",
        description: "Last read-only step. It shows how loaded the node is, which volumes exist, which Ingress objects exist, and where <code>local-path</code> keeps its data.",
        parts: [
          { text: "get node jupiter --show-labels", explanation: "labels you can use to pin pods" },
          { text: "describe node jupiter", explanation: "capacity, requests, pressure conditions" },
          { text: "top node / top pods -A", explanation: "real CPU and memory use" },
          { text: "get pvc,pv -A", explanation: "existing volumes and claims" },
          { text: "get ingress -A", explanation: "existing Ingress routes" },
          { text: "get configmap local-path-config -o yaml", explanation: "where local-path writes on disk" },
        ],
        example: "sudo kubectl get node jupiter --show-labels\nsudo kubectl describe node jupiter\nsudo kubectl top node\n# NAME      CPU(cores)   CPU(%)   MEMORY(bytes)   MEMORY(%)\n# jupiter   77m          1%       1510Mi          19%\nsudo kubectl top pods -A\nsudo kubectl get pvc,pv -A\nsudo kubectl get ingress -A\nsudo kubectl -n kube-system get configmap local-path-config -o yaml",
        why: "At the first inventory the node used about 77 millicores and 1.5 GiB, with no memory, disk or PID pressure. That is enough headroom for Keycloak plus PostgreSQL. Both get explicit requests and limits, because the node is shared.",
      },
    ],
  },

  // ── Observed state ───────────────────────────────────────────────────────

  {
    type: 'prose',
    title: 'Observed Cluster State (29 July 2026)',
    content: "\n      <table style=\"width:100%; border-collapse:collapse;\">\n        <tr style=\"text-align:left; border-bottom:1px solid var(--border);\"><th style=\"padding:0.25rem 0.5rem;\">Property</th><th style=\"padding:0.25rem 0.5rem;\">Value</th></tr>\n        <tr><td style=\"padding:0.25rem 0.5rem;\">Nodes</td><td style=\"padding:0.25rem 0.5rem;\">One: <code>jupiter</code> (k3s server + control plane), <code>Ready</code></td></tr>\n        <tr><td style=\"padding:0.25rem 0.5rem;\">Hardware</td><td style=\"padding:0.25rem 0.5rem;\">Raspberry Pi 5, 8 GB, ARM64 (<code>aarch64</code>)</td></tr>\n        <tr><td style=\"padding:0.25rem 0.5rem;\">OS</td><td style=\"padding:0.25rem 0.5rem;\">Debian 13 (<code>trixie</code>)</td></tr>\n        <tr><td style=\"padding:0.25rem 0.5rem;\">Kubernetes</td><td style=\"padding:0.25rem 0.5rem;\"><code>v1.35.4+k3s1</code>, containerd <code>2.2.3-k3s1</code></td></tr>\n        <tr><td style=\"padding:0.25rem 0.5rem;\">Node address</td><td style=\"padding:0.25rem 0.5rem;\"><code>192.168.0.113</code> (LAN)</td></tr>\n        <tr><td style=\"padding:0.25rem 0.5rem;\">Storage</td><td style=\"padding:0.25rem 0.5rem;\">NVMe <code>CT500P310SSD8</code>, ext4 root, about 431 GB free</td></tr>\n        <tr><td style=\"padding:0.25rem 0.5rem;\">Default StorageClass</td><td style=\"padding:0.25rem 0.5rem;\"><code>local-path</code>, <code>WaitForFirstConsumer</code>, reclaim <strong>Delete</strong></td></tr>\n        <tr><td style=\"padding:0.25rem 0.5rem;\">Ingress</td><td style=\"padding:0.25rem 0.5rem;\">Bundled Traefik on ports 80 and 443</td></tr>\n        <tr><td style=\"padding:0.25rem 0.5rem;\">Load</td><td style=\"padding:0.25rem 0.5rem;\">about 77 m CPU, 1.5 GiB memory; no pressure</td></tr>\n        <tr><td style=\"padding:0.25rem 0.5rem;\">Keycloak hostname</td><td style=\"padding:0.25rem 0.5rem;\"><code>auth.baiganio.io</code></td></tr>\n      </table>\n      <h4 style=\"margin-top:1rem;\">Two things to remember</h4>\n      <ul>\n        <li><strong>Reclaim policy <code>Delete</code>.</strong> Deleting a PersistentVolumeClaim can delete the database volume. A normal pod delete or rollout does not.</li>\n        <li><strong>No <code>sudo</code>-free kubectl.</strong> The <code>lk</code> account cannot read <code>/etc/rancher/k3s/k3s.yaml</code>, so inventory commands use <code>sudo kubectl</code>. A future CI runner gets a narrow identity limited to the <code>keycloak</code> namespace, never the admin kubeconfig.</li>\n      </ul>\n      <p>This inventory is a snapshot. The cluster has changed since: always run the inventory again before you act on it.</p>\n    ",
  },

];
