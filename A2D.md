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

## Platform contract (from `docs/briefs/bgapi-aperio.md`)

- 2026-12-16 Runbook: shared intake folder `/srv/scroogecorp/intake` on `jupiter` (owner, mode from the container user IDs),
  one service token in 2 Secrets (`aperio-service-token`, `bgapi-runtime` key `aperio-service-token`), rotation, order.
