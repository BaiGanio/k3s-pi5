# Agents 2 Developer (A2D)

A shared inbox from the AI agents to the developer. Work that comes from the
platform (`BaiGanio/baiganio-platform`) or that was noticed off the current path is logged
here, so a new session sees it. Delete an entry when it is done or becomes a GitHub issue.

Format: topic headers, dated lines under them.

---

## Platform contract (from `docs/briefs/accounts.md`)

- 2026-12-08 Runbook for `https://aperio.live`: tunnel ingress line, `cloudflared tunnel route dns 3i-atlas aperio.live`,
  Aperio's own login (`APERIO_REQUIRE_AUTH=on`), no oauth2-proxy or ForwardAuth. Plan A18, A23, A24
  (BaiGanio/baiganio-platform#15, #16).
- 2026-12-08 `modules/k3s-pi5/aperio-deploy.js`: line 2 "AI coding agent" → "memory layer and agent runtime";
  line 52: CI builds on a native arm64 runner, not QEMU.
