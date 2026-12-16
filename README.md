# TubeArchivist Turnoff

This Compose project watches TubeArchivist tasks and an rclone media sync. It triggers a Home Assistant webhook once TubeArchivist has no shutdown-blocking tasks and rclone has completed successfully.

## Configure

1. Copy `.env.sample` to `.env`.
2. Set the Home Assistant webhook URL, TubeArchivist URL and API token.
3. Set `RCLONE_CONFIG_PATH` to the host directory containing `rclone.conf` and `TUBEARCHIVIST_MEDIA_PATH` to TubeArchivist's media directory. The rclone config must contain a remote named `gdrive`.
4. Set a unique `RCLONE_RC_USER` and strong `RCLONE_RC_PASS`.
5. Ensure the external Docker network `shared_network` exists and that TubeArchivist is reachable from it at `TUBEARCHIVIST_URL`.

The sample paths are examples; replace them with absolute paths on the Docker host. Keep `.env` private because it contains credentials.

## Start

From this directory, run:

```sh
docker compose up -d --build
```

The `rclone-sync` service runs `rclone sync` from the TubeArchivist media directory to `gdrive:TubeArchivist`. Its status endpoint is available on the Docker host at `127.0.0.1:5572`; it uses the configured RC credentials. After the sync exits, the service records its exit code in a shared volume so the watcher can verify completion even after the rclone endpoint closes.

The watcher checks TubeArchivist and rclone every five minutes. If rclone exits unsuccessfully or its status cannot be verified, the webhook is held. On success, the Home Assistant webhook is sent once for that watcher run.

## Logs

```sh
docker compose logs -f tubearchivistturnoff rclone-sync
```

