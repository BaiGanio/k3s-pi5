# Brief: BaiGanio Account (k3s-pi5)

> Status: APPROVED 2026-12-08. Changed 2026-12-09 (#16). Copied from baiganio-platform `plans/accounts/brief-k3s-pi5.md`. Do not edit it here.
> To change it, open an issue in `BaiGanio/baiganio-platform` (template "Change request").
> Master plan: baiganio-platform `plans/accounts/README.md` (private).
> Issues: BaiGanio/baiganio-platform#15, #16.
> This brief has all you need. You do not need the platform repo.

## Goal

The runbook shows how `https://aperio.live` reaches Aperio on the Pi through the Cloudflare Tunnel.

## Work

1. `aperio.live` is a second Cloudflare zone, in the same account as `baiganio.io`.
2. Tunnel `config.yml`: add `- hostname: aperio.live` → `http://localhost:80`, above the catch-all.
3. DNS route: `cloudflared tunnel route dns 3i-atlas aperio.live`.
4. `modules/k3s-pi5/aperio-deploy.js`: the host, Aperio's own login (`APERIO_REQUIRE_AUTH=on`), and two fixes:
   line 2 "AI coding agent" → "memory layer and agent runtime"; line 52: CI builds on a native arm64 runner, not QEMU.
5. No oauth2-proxy and no Traefik ForwardAuth middleware for `aperio.live`. Remove them from the runbook if they are there.

## Works when

1. `dig +short aperio.live` resolves through Cloudflare.
2. `curl -I https://aperio.live` → 302 to `auth.baiganio.io` (not 1016, not 404).
