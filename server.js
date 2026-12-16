
import axios from "axios";
import "dotenv/config";
import { delay } from "./utils/delay.js";;
import { retry } from "./homeassistant/retryWrapper.js";
import { triggerHomeAssistantWebhook } from "./homeassistant/homeAssistantWebhook.js";


const TUBEARCHIVIST_URL = process.env.TUBEARCHIVIST_URL;
const TUBEARCHIVIST_TOKEN = process.env.TUBEARCHIVIST_TOKEN;
const RCLONE_RC_URL = process.env.RCLONE_RC_URL || "http://rclone-sync:5572";
const RCLONE_RC_USER = process.env.RCLONE_RC_USER;
const RCLONE_RC_PASS = process.env.RCLONE_RC_PASS;
const MIN_POLL_INTERVAL_MS = 10 * 1000;
const MAX_POLL_INTERVAL_MS = 5 * 60 * 1000;

function getStatusSignature(status, rcloneStatus) {
  return JSON.stringify({
    safeToShutdown: status.safeToShutdown,
    tasks: status.shutdownBlockingTasks,
    tubeArchivistError: status.error,
    rcloneComplete: rcloneStatus.complete,
    transferring: rcloneStatus.transferring,
    checking: rcloneStatus.checking,
    rcloneError: rcloneStatus.error,
  });
}

function nextPollInterval(previousSignature, currentSignature, currentInterval) {
  if (currentSignature !== previousSignature) return MIN_POLL_INTERVAL_MS;
  return Math.min(currentInterval * 2, MAX_POLL_INTERVAL_MS);
}

async function checkRcloneStatus() {
  try {
    const { data } = await axios.post(
      `${RCLONE_RC_URL}/core/stats`,
      {},
      {
        auth: RCLONE_RC_USER || RCLONE_RC_PASS
          ? { username: RCLONE_RC_USER || "", password: RCLONE_RC_PASS || "" }
          : undefined,
        timeout: 5000,
      }
    );

    const transferring = Array.isArray(data.transferring) ? data.transferring : [];
    const checking = Array.isArray(data.checking) ? data.checking : [];
    const busy = transferring.length > 0 || checking.length > 0;
    return { busy, complete: !busy, transferring, checking };
  } catch (error) {
    console.error("Failed to check rclone status:", error.response?.status, error.message);
    return { busy: true, complete: false, error: "Unable to verify rclone status" };
  }
}

async function checkTubeArchivistStatus() {
  try {
    // Get Tube Archivist task history
    const { data } = await axios.get(
      `${TUBEARCHIVIST_URL}/api/task/by-name/`,
      {
        headers: {
          Authorization: `Token ${TUBEARCHIVIST_TOKEN}`,
        },
        timeout: 5000,
      }
    );

    const tasks = Array.isArray(data) ? data : data.data || [];

    const activeStates = new Set([
      "PENDING",
      "STARTED",
      "RETRY",
      "RECEIVED",
    ]);

    const activeTasks = tasks.filter(task =>
      activeStates.has(task.status)
    );

    const downloading = activeTasks.some(
      task =>
        task.name === "download_pending" ||
        task.name === "download"
    );

    const scanning = activeTasks.some(
      task =>
        task.name === "update_subscribed" ||
        task.name === "rescan_pending" ||
        task.name === "extract_download"
    );

   // Only these activities should prevent shutdown.
// A pending check_reindex, failed conversion, etc. should NOT
// prevent the device from shutting down.
const shutdownBlockingTasks = activeTasks.filter(task =>
  task.name === "download_pending" ||
  task.name === "download" ||
  task.name === "update_subscribed" ||
  task.name === "rescan_pending" ||
  task.name === "extract_download"
);

const busy = shutdownBlockingTasks.length > 0;

return {
  busy,
  downloading,
  scanning,
  safeToShutdown: !busy,

  activeTasks: activeTasks.map(task => ({
    name: task.name,
    status: task.status,
    task_id: task.task_id,
  })),

  shutdownBlockingTasks: shutdownBlockingTasks.map(task => ({
    name: task.name,
    status: task.status,
    task_id: task.task_id,
  })),
};

  } catch (error) {
    console.error(
      "Failed to check Tube Archivist:",
      error.response?.status,
      error.message
    );

    // FAIL SAFE
    return {
      busy: true,
      downloading: false,
      scanning: false,
      safeToShutdown: false,
      error: "Unable to verify Tube Archivist status",
    };
  }
}


async function main() {
  let previousSignature;
  let pollIntervalMs = MIN_POLL_INTERVAL_MS;

  while (true) {
    try {
      const status = await checkTubeArchivistStatus();
      const rcloneStatus = await checkRcloneStatus();

      console.log(JSON.stringify({ tubeArchivist: status, rclone: rcloneStatus }, null, 2));
      const signature = getStatusSignature(status, rcloneStatus);
      pollIntervalMs = nextPollInterval(previousSignature, signature, pollIntervalMs);
      previousSignature = signature;

      if (status.safeToShutdown && rcloneStatus.complete) {
        const webhookSent = await retry(
          triggerHomeAssistantWebhook,
          { status: "success" },
          "homeassistant-success",
          5
        );
        if (webhookSent) {
          console.log("Both TubeArchivist and rclone completed; webhook sent.");
          return;
        }
      }
    } catch (error) {
      console.error("Status check failed:", error.message);
      pollIntervalMs = Math.min(pollIntervalMs * 2, MAX_POLL_INTERVAL_MS);
    }

    console.log(`⏳ Checking again in ${Math.round(pollIntervalMs / 1000)} seconds.\n`);
    await delay(pollIntervalMs);
  }
}

main();
