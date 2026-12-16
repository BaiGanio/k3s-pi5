# Brief: BGAPI calls Aperio (k3s-pi5)

> Status: APPROVED 2026-12-16. Copied from baiganio-platform `plans/bgapi-aperio/brief-k3s-pi5.md`. Do not edit it here.
> To change it, open an issue in `BaiGanio/baiganio-platform` (template "Change request").
> Master plan: baiganio-platform `plans/bgapi-aperio/README.md` (private).
> This brief has all you need. You do not need the platform repo.

## Goal

The runbook shows how BGAPI and Aperio share one intake folder and one token on the Pi.

## Work

1. One node today: `jupiter` (checked 2026-12-16). Write in the runbook: if a node is added, both pods need
   `nodeSelector` to `jupiter`, because the folder lives on that host.
2. Host folder `/srv/scroogecorp/intake`. Find the user ID of each container
   (`kubectl -n bgapi exec deploy/bgapi -- id`, `kubectl -n aperio exec deploy/aperio -- id`).
   BGAPI must write, Aperio must read. Set owner and mode to match. No `chmod 777`.
3. One token: `openssl rand -hex 32`. Put the same value in 2 Secrets:
   - ns `aperio`: Secret `aperio-service-token`, key `token`.
   - ns `bgapi`: Secret `bgapi-runtime`, key `aperio-service-token`.
   Never write the value in the runbook (public repo). Show only the commands.
4. Rotate: new value in both Secrets, then `kubectl rollout restart` both deployments.
5. Order: Secrets and folder first, then Aperio deploy, then BGAPI (Flux).

## Works when

1. `kubectl -n bgapi exec deploy/bgapi -- touch /intake/check.txt` works.
2. `kubectl -n aperio exec deploy/aperio -- ls /intake` shows `check.txt`, and Aperio cannot write there.
