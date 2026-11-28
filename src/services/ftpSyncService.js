require("dotenv").config();

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const {
  listRemoteCsvFiles,
  downloadRemoteFile,
} = require("./ftpService");

const { processFile } = require("./inventoryImport");

const FEED_DIR = path.resolve(
  process.cwd(),
  process.env.FEED_DIR || "./feed"
);

const INBOX_DIR = path.join(FEED_DIR, "inbox");
const PROCESSED_DIR = path.join(FEED_DIR, "processed");
const FAILED_DIR = path.join(FEED_DIR, "failed");

const LOCK_PATH = path.join(FEED_DIR, ".ftp-sync.lock");
const STATE_PATH = path.join(FEED_DIR, ".ftp-sync-state.json");

const MIN_STABLE_SECONDS = Number(
  process.env.FTP_MIN_STABLE_SECONDS || 120
);

const MIN_STABLE_POLLS = 2;

const SYNC_MODE = String(
  process.env.FTP_SYNC_MODE || "dry-run"
).toLowerCase();

const IGNORED_FILE_HASHES = new Set(
  String(process.env.FTP_IGNORE_SHA256 || "")
    .split(",")
    .map((hash) => hash.trim().toLowerCase())
    .filter(Boolean)
);

const MAX_IMPORT_ATTEMPTS = Number(
  process.env.FTP_MAX_IMPORT_ATTEMPTS || 3
);

if (!["dry-run", "download-only", "production"].includes(SYNC_MODE)) {
  throw new Error(`Invalid FTP_SYNC_MODE: ${SYNC_MODE}`);
}

if (
  !Number.isFinite(MIN_STABLE_SECONDS) ||
  MIN_STABLE_SECONDS < 0
) {
  throw new Error(
    "FTP_MIN_STABLE_SECONDS must be a non-negative number."
  );
}

if (
  !Number.isInteger(MAX_IMPORT_ATTEMPTS) ||
  MAX_IMPORT_ATTEMPTS < 1
) {
  throw new Error(
    "FTP_MAX_IMPORT_ATTEMPTS must be a positive integer."
  );
}

for (const hash of IGNORED_FILE_HASHES) {
  if (!/^[a-f0-9]{64}$/.test(hash)) {
    throw new Error(
      "FTP_IGNORE_SHA256 contains an invalid SHA-256 hash."
    );
  }
}

const ensureFolders = () => {
  fs.mkdirSync(INBOX_DIR, { recursive: true });
  fs.mkdirSync(PROCESSED_DIR, { recursive: true });
  fs.mkdirSync(FAILED_DIR, { recursive: true });
};

const loadState = () => {
  if (!fs.existsSync(STATE_PATH)) {
    return {};
  }

  try {
    const state = JSON.parse(
      fs.readFileSync(STATE_PATH, "utf8")
    );

    if (
      !state ||
      typeof state !== "object" ||
      Array.isArray(state)
    ) {
      throw new Error("State must be a JSON object.");
    }

    return state;
  } catch (error) {
    throw new Error(
      `FTP sync state file is invalid. Stop and inspect ${STATE_PATH}: ${error.message}`
    );
  }
};

const saveState = (state) => {
  const temporaryPath = `${STATE_PATH}.tmp`;

  fs.writeFileSync(
    temporaryPath,
    JSON.stringify(state, null, 2),
    "utf8"
  );

  fs.renameSync(temporaryPath, STATE_PATH);
};

const getFingerprint = (file) => {
  let modifiedAt = null;

  if (file.modifiedAt) {
    const date = new Date(file.modifiedAt);

    if (!Number.isNaN(date.getTime())) {
      modifiedAt = date.toISOString();
    }
  }

  return JSON.stringify({
    name: file.name,
    size: file.size,
    modifiedAt,
  });
};

const acquireLock = () => {
  try {
    const fd = fs.openSync(LOCK_PATH, "wx");

    fs.writeFileSync(
      fd,
      JSON.stringify({
        pid: process.pid,
        startedAt: new Date().toISOString(),
      })
    );

    return fd;
  } catch (error) {
    if (error.code === "EEXIST") {
      console.log(
        "FTP synchronization lock already exists. Skipping this run."
      );

      console.log(
        "Inspect the lock before removing it; another sync may still be running."
      );

      return null;
    }

    throw error;
  }
};

const releaseLock = (fd) => {
  if (fd === null) return;

  try {
    fs.closeSync(fd);
  } catch (error) {
    console.error(
      "Could not close FTP lock:",
      error.message
    );
  }

  try {
    if (fs.existsSync(LOCK_PATH)) {
      fs.unlinkSync(LOCK_PATH);
    }
  } catch (error) {
    console.error(
      "Could not remove FTP lock:",
      error.message
    );
  }
};

const calculateHash = (filePath) => {
  const hash = crypto.createHash("sha256");
  const contents = fs.readFileSync(filePath);

  hash.update(contents);

  return hash.digest("hex");
};

const isStable = (remoteFile, state) => {
  const fingerprint = getFingerprint(remoteFile);
  const now = Date.now();
  const previous = state[remoteFile.name];

  if (!previous || previous.fingerprint !== fingerprint) {
    state[remoteFile.name] = {
      fingerprint,
      firstSeenAt: now,
      stablePolls: 1,
    };

    return false;
  }

  previous.stablePolls =
    (previous.stablePolls || 1) + 1;

  const elapsedSeconds =
    (now - previous.firstSeenAt) / 1000;

  return (
    previous.stablePolls >= MIN_STABLE_POLLS &&
    elapsedSeconds >= MIN_STABLE_SECONDS
  );
};

const validateRemoteFile = (file) => {
  if (
    !file ||
    typeof file.name !== "string" ||
    path.posix.basename(file.name) !== file.name ||
    file.name.includes("\\") ||
    !file.name.toLowerCase().endsWith(".csv") ||
    !Number.isSafeInteger(file.size) ||
    file.size <= 0
  ) {
    throw new Error(
      "FTP returned invalid CSV file information."
    );
  }
};

const getVerifiedRemoteFile = async (originalFile) => {
  const latestFiles = await listRemoteCsvFiles();

  const latestFile = latestFiles.find(
    (file) => file.name === originalFile.name
  );

  if (!latestFile) {
    throw new Error(
      "Remote file disappeared before download."
    );
  }

  validateRemoteFile(latestFile);

  if (
    getFingerprint(latestFile) !==
    getFingerprint(originalFile)
  ) {
    return null;
  }

  return latestFile;
};

const downloadAndVerify = async (remoteFile) => {
  const downloaded = await downloadRemoteFile(
    remoteFile.name,
    INBOX_DIR
  );

  try {
    if (downloaded.size !== remoteFile.size) {
      throw new Error(
        `File size mismatch. FTP: ${remoteFile.size}, downloaded: ${downloaded.size}`
      );
    }

    const latestFile = await getVerifiedRemoteFile(
      remoteFile
    );

    if (!latestFile) {
      throw new Error(
        "Remote file changed during download. Download rejected."
      );
    }

    return {
      ...downloaded,
      hash: calculateHash(downloaded.path),
    };
  } catch (error) {
    if (fs.existsSync(downloaded.path)) {
      fs.unlinkSync(downloaded.path);
    }

    throw error;
  }
};

const syncFtpFiles = async () => {
  ensureFolders();

  const lockFd = acquireLock();

  if (lockFd === null) {
    return {
      skipped: true,
      reason: "Another FTP synchronization may be running.",
    };
  }

  const summary = {
    discovered: 0,
    waiting: 0,
    downloaded: 0,
    ignored: 0,
    imported: 0,
    duplicates: 0,
    failed: 0,
  };

  try {
    console.log("========== FTP SYNC STARTED ==========");
    console.log(`Mode: ${SYNC_MODE}`);

    const state = loadState();
    const remoteFiles = await listRemoteCsvFiles();

    summary.discovered = remoteFiles.length;

    console.log(
      `Remote CSV files found: ${remoteFiles.length}`
    );

    for (const remoteFile of remoteFiles) {
      try {
        validateRemoteFile(remoteFile);

        const fingerprint = getFingerprint(remoteFile);

        let fileState = state[remoteFile.name];

        if (
          !fileState ||
          typeof fileState !== "object" ||
          Array.isArray(fileState)
        ) {
          fileState = {};
          state[remoteFile.name] = fileState;
        }

        // Do not process an already completed remote version.
        if (
          fileState.completedFingerprint === fingerprint
        ) {
          console.log(
            `Already handled: ${remoteFile.name}`
          );
          continue;
        }

        // Do not repeatedly process a known excluded file.
        if (
          fileState.ignoredFingerprint === fingerprint
        ) {
          console.log(
            `Previously excluded: ${remoteFile.name}`
          );
          continue;
        }

        // Stop after the configured number of failed attempts.
        if (
          fileState.failedFingerprint === fingerprint &&
          (fileState.failedAttempts || 0) >=
            MAX_IMPORT_ATTEMPTS
        ) {
          console.log(
            `Maximum import attempts reached; manual review required: ${remoteFile.name}`
          );
          continue;
        }

        // Confirm that the remote file has stopped changing.
        if (!isStable(remoteFile, state)) {
          summary.waiting++;

          console.log(
            `Waiting for upload to finish: ${remoteFile.name}`
          );

          saveState(state);
          continue;
        }

        saveState(state);

        // Dry run never downloads or imports.
        if (SYNC_MODE === "dry-run") {
          console.log(
            `[DRY RUN] Stable file detected: ${remoteFile.name}`
          );

          console.log(
            "[DRY RUN] No download or database import performed."
          );

          continue;
        }

        let localPath = path.join(
          INBOX_DIR,
          remoteFile.name
        );

        let fileHash;

        // Reuse a previously verified download when available.
        const alreadyDownloaded =
          fileState.downloadedFingerprint === fingerprint &&
          fs.existsSync(localPath);

        if (alreadyDownloaded) {
          console.log(
            `Using previously verified local download: ${remoteFile.name}`
          );

          fileHash = calculateHash(localPath);
        } else {
          // Never overwrite an unverified local file.
          if (fs.existsSync(localPath)) {
            throw new Error(
              `A local file with this name already exists but is not verified by sync state: ${localPath}. Inspect it manually; it will not be overwritten.`
            );
          }

          console.log(
            `Downloading: ${remoteFile.name}`
          );

          const downloaded = await downloadAndVerify(
            remoteFile
          );

          localPath = downloaded.path;
          fileHash = downloaded.hash;

          fileState.downloadedFingerprint = fingerprint;
          fileState.downloadedHash = fileHash;

          summary.downloaded++;

          saveState(state);

          console.log(
            `Download verified: ${remoteFile.name} (${downloaded.size} bytes)`
          );
        }

        // Download-only mode must never call the importer.
        if (SYNC_MODE === "download-only") {
          console.log(
            `[DOWNLOAD ONLY] Saved to feed/inbox: ${remoteFile.name}`
          );

          console.log(
            "[DOWNLOAD ONLY] PostgreSQL was not accessed for an import."
          );

          continue;
        }

        // Exclude the previously imported sample by its exact content hash.
        if (IGNORED_FILE_HASHES.has(fileHash)) {
          fileState.ignoredFingerprint = fingerprint;
          fileState.ignoredHash = fileHash;

          saveState(state);

          summary.ignored++;

          console.log(
            `Excluded known sample file: ${remoteFile.name}`
          );

          continue;
        }

        // Database ImportRun fileHash is the duplicate authority.
        console.log(
          `Importing: ${remoteFile.name}`
        );

        try {
          const result = await processFile(localPath, {
            skipAgeCheck: true,
          });

          fileState.completedFingerprint = fingerprint;
          fileState.completedHash = fileHash;

          fileState.downloadedFingerprint = null;
          fileState.downloadedHash = null;

          delete fileState.failedFingerprint;
          delete fileState.failedAttempts;
          delete fileState.lastError;

          saveState(state);

          if (result.duplicate) {
            summary.duplicates++;

            console.log(
              `Already imported; duplicate skipped: ${remoteFile.name}`
            );
          } else {
            summary.imported++;

            console.log(
              `Import successful: ${remoteFile.name}`
            );

            console.log(
              `Inserted: ${result.insertedCount}, ` +
              `Updated: ${result.updatedCount}, ` +
              `Skipped: ${result.rowsSkipped}`
            );
          }
        } catch (error) {
          fileState.failedFingerprint = fingerprint;

          fileState.failedAttempts =
            (fileState.failedAttempts || 0) + 1;

          fileState.lastError = error.message;

          saveState(state);

          throw error;
        }
      } catch (error) {
        summary.failed++;

        console.error(
          `FTP file processing failed (${remoteFile.name}):`,
          error.message
        );
      }
    }

    console.log("========== FTP SYNC SUMMARY ==========");
    console.log(JSON.stringify(summary, null, 2));
    console.log("======================================");

    return summary;
  } finally {
    releaseLock(lockFd);
  }
};

module.exports = {
  syncFtpFiles,
};