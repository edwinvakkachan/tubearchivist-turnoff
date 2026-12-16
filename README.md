# TubeArchivist Turnoff

This Compose project watches TubeArchivist tasks and an rclone media sync. It triggers a Home Assistant webhook once TubeArchivist has no shutdown-blocking tasks and rclone has completed successfully.

## Configure

1. Copy `.env.sample` to `.env`.
2. Set the Home Assistant webhook URL, TubeArchivist URL and API token.
3. Set `RCLONE_RC_URL` to the rclone RC API address on the device running the separate rclone stack.
4. Set `RCLONE_RC_USER` and `RCLONE_RC_PASS` to match the credentials configured in that stack.
5. Ensure the external Docker network `shared_network` exists and that TubeArchivist is reachable from it at `TUBEARCHIVIST_URL`.

The rclone device must expose its RC API at an address reachable by the TubeArchivist Turnoff container. A port published only on `127.0.0.1` is reachable only from that same device; use a private LAN/VPN address or another secure route between the devices. Keep `.env` private because it contains credentials.

## Start

From this directory, run:

```sh
docker compose up -d --build
```

The rclone sync runs in the separate stack. This project queries its authenticated `core/stats` endpoint and treats it as idle when there are no active transfers or checks.

The watcher checks TubeArchivist and rclone every five minutes. If rclone exits unsuccessfully or its status cannot be verified, the webhook is held. On success, the Home Assistant webhook is sent once for that watcher run.

## Logs

```sh
docker compose logs -f tubearchivistturnoff
```

