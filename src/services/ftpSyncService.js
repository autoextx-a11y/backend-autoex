require("dotenv").config();

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const {
  listRemoteCsvFiles,
  downloadRemoteFile,
  moveRemoteFileToProcessed,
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

/*
 * A failed file may become importable after a parser or mapper deployment.
 * Include the importer, mapper, FTP service and this synchronizer in the
 * fingerprint. A changed implementation resets only the import retry count;
 * it never clears a recorded successful database commit or archive retry.
 */
const IMPORTER_FINGERPRINT = crypto
  .createHash("sha256")
  .update(fs.readFileSync(require.resolve("./inventoryImport")))
  .update(fs.readFileSync(require.resolve("./vehicleMapper")))
  .update(fs.readFileSync(require.resolve("./ftpService")))
  .update(fs.readFileSync(__filename))
  .digest("hex");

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
    !/\.(?:csv|txt)$/i.test(file.name) ||
    !Number.isSafeInteger(file.size) ||
    file.size <= 0
  ) {
    throw new Error(
      "FTP returned invalid inventory file information."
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

const clearImportFailureState = (fileState) => {
  delete fileState.failedFingerprint;
  delete fileState.failedAttempts;
  delete fileState.lastError;
};

const clearArchiveRetryState = (fileState) => {
  delete fileState.archiveRetryFingerprint;
  delete fileState.archiveRetryAttempts;
  delete fileState.lastArchiveError;
};

/*
 * Mark a remote file as complete only after the FTP server confirms that the
 * original has been renamed into its remote processed directory.
 */
const markRemoteArchiveComplete = (
  fileState,
  fingerprint,
  archivedHash,
  remoteArchive
) => {
  fileState.completedFingerprint = fingerprint;
  fileState.completedHash = archivedHash || null;
  fileState.completedAt = new Date().toISOString();

  fileState.downloadedFingerprint = null;
  fileState.downloadedHash = null;

  delete fileState.databaseCommittedFingerprint;
  delete fileState.databaseCommittedHash;
  delete fileState.databaseCommittedDuplicate;
  delete fileState.databaseCommittedAt;

  delete fileState.remoteArchivePath;

  clearImportFailureState(fileState);
  clearArchiveRetryState(fileState);

  if (remoteArchive && remoteArchive.remotePath) {
    fileState.remoteArchivePath = remoteArchive.remotePath;
  }
};

/*
 * Retry only the FTP archive step after PostgreSQL has already confirmed the
 * import. This path deliberately does not download or invoke processFile()
 * again, preventing unnecessary re-import attempts when FTP rename fails.
 */
const retryRemoteArchive = async ({
  remoteFile,
  fingerprint,
  fileState,
  state,
  summary,
  countAsRetry = false,
}) => {
  let remoteArchive;

  try {
    if (typeof moveRemoteFileToProcessed !== "function") {
      throw new Error(
        "ftpService.moveRemoteFileToProcessed is unavailable. Deploy the matching ftpService.js before enabling remote archiving."
      );
    }

    remoteArchive = await moveRemoteFileToProcessed(
      remoteFile.name
    );
  } catch (error) {
    fileState.archiveRetryFingerprint = fingerprint;
    fileState.archiveRetryAttempts =
      (fileState.archiveRetryAttempts || 0) + 1;
    fileState.lastArchiveError = error.message;

    saveState(state);

    if (summary) {
      summary.archiveFailed++;
    }

    console.error(
      `Database import is already successful, but FTP archiving failed for ${remoteFile.name}. Only the archive step will be retried; the database import will not be repeated.`,
      error.message
    );

    return false;
  }

  // The FTP server confirmed the remote rename. Mark the file complete now.
  markRemoteArchiveComplete(
    fileState,
    fingerprint,
    fileState.databaseCommittedHash || fileState.downloadedHash,
    remoteArchive
  );

  try {
    saveState(state);
  } catch (stateError) {
    // The remote file is already safely archived. Do not report the FTP move
    // as failed or attempt another database import because local state saving
    // failed after the remote rename.
    console.error(
      `Remote FTP archive succeeded for ${remoteFile.name}, but the local sync state could not be saved.`,
      stateError.message
    );
  }

  if (summary && countAsRetry) {
    summary.archivedRetries++;
  }

  console.log(
    `Remote FTP archive completed: ${remoteFile.name}`
  );

  if (remoteArchive && remoteArchive.remotePath) {
    console.log(
      `Original FTP file archived at: ${remoteArchive.remotePath}`
    );
  }

  return true;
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
    archiveFailed: 0,
    archivedRetries: 0,
  };

  try {
    console.log("========== FTP SYNC STARTED ==========");
    console.log(`Mode: ${SYNC_MODE}`);

    const state = loadState();
    const remoteFiles = await listRemoteCsvFiles();

    summary.discovered = remoteFiles.length;

    console.log(
      `Remote inventory files found: ${remoteFiles.length}`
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

        /*
         * Reset exhausted import retries only after importer-related code
         * changes. Do not reset successful DB commit or archive retry markers.
         */
        if (fileState.importerFingerprint !== IMPORTER_FINGERPRINT) {
          fileState.importerFingerprint = IMPORTER_FINGERPRINT;
          fileState.failedAttempts = 0;
          delete fileState.failedFingerprint;
          delete fileState.lastError;
        }

        // A remote file is complete only after remote archiving succeeded.
        if (fileState.completedFingerprint === fingerprint) {
          console.log(
            `Already handled: ${remoteFile.name}`
          );
          continue;
        }

        // Do not repeatedly process a known excluded file.
        if (fileState.ignoredFingerprint === fingerprint) {
          console.log(
            `Previously excluded: ${remoteFile.name}`
          );
          continue;
        }

        /*
         * Important recovery path: PostgreSQL already committed this exact
         * remote version, but FTP archiving failed (or the process stopped
         * between the database commit and the FTP rename). Retry FTP rename
         * directly. Do not re-download and do not call processFile again.
         */
        if (
          fileState.databaseCommittedFingerprint === fingerprint ||
          fileState.archiveRetryFingerprint === fingerprint
        ) {
          console.log(
            `Database import already committed; retrying FTP archive only: ${remoteFile.name}`
          );

          await retryRemoteArchive({
            remoteFile,
            fingerprint,
            fileState,
            state,
            summary,
            countAsRetry: true,
          });

          continue;
        }

        // Stop after the configured number of failed database-import attempts.
        if (
          fileState.failedFingerprint === fingerprint &&
          (fileState.failedAttempts || 0) >= MAX_IMPORT_ATTEMPTS
        ) {
          console.log(
            `Maximum import attempts reached; manual review required: ${remoteFile.name}`
          );

          saveState(state);
          continue;
        }

        // Confirm that the remote file has stopped changing before downloading.
        const stable = isStable(remoteFile, state);

        // isStable() can replace the state object when a remote file changes.
        // Refresh the reference so all following updates are saved correctly.
        fileState = state[remoteFile.name];

        if (!stable) {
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
            `[DRY RUN] Stable inventory file detected: ${remoteFile.name}`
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

        // Reuse a previously verified local download when available.
        const alreadyDownloaded =
          fileState.downloadedFingerprint === fingerprint &&
          fs.existsSync(localPath);

        if (alreadyDownloaded) {
          console.log(
            `Using previously verified local download: ${remoteFile.name}`
          );

          fileHash = calculateHash(localPath);

          if (
            fileState.downloadedHash &&
            fileState.downloadedHash !== fileHash
          ) {
            throw new Error(
              `Local download hash changed unexpectedly for ${remoteFile.name}. The file will not be imported.`
            );
          }
        } else {
          // Never overwrite a local file that is not verified by sync state.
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

        // Download-only mode never calls the PostgreSQL importer.
        if (SYNC_MODE === "download-only") {
          console.log(
            `[DOWNLOAD ONLY] Saved to feed/inbox: ${remoteFile.name}`
          );

          console.log(
            "[DOWNLOAD ONLY] PostgreSQL was not accessed for an import."
          );

          continue;
        }

        // Exclude previously imported sample data by exact content hash.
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

        console.log(
          `Importing: ${remoteFile.name}`
        );

        let result;

        try {
          result = await processFile(localPath, {
            skipAgeCheck: true,
          });
        } catch (error) {
          // Only a failed processing attempt consumes the import retry limit.
          fileState.failedFingerprint = fingerprint;
          fileState.failedAttempts =
            (fileState.failedAttempts || 0) + 1;
          fileState.lastError = error.message;

          saveState(state);

          throw error;
        }

        /*
         * processFile() returns only after its PostgreSQL transaction succeeds
         * (or the DB confirms this exact hash was previously imported). Persist
         * that fact before attempting FTP rename. If the rename fails, the next
         * cron run retries only the rename, not the database import.
         */
        fileState.databaseCommittedFingerprint = fingerprint;
        fileState.databaseCommittedHash = fileHash;
        fileState.databaseCommittedDuplicate = Boolean(result.duplicate);
        fileState.databaseCommittedAt = new Date().toISOString();

        fileState.downloadedFingerprint = null;
        fileState.downloadedHash = null;

        clearImportFailureState(fileState);

        // Record the commit marker before remote archiving to make recovery safe.
        saveState(state);

        if (result.duplicate) {
          summary.duplicates++;

          console.log(
            `Database already contains this exact file hash; duplicate import skipped: ${remoteFile.name}`
          );
        } else {
          summary.imported++;

          console.log(
            `PostgreSQL import committed successfully: ${remoteFile.name}`
          );

          console.log(
            `Inserted: ${result.insertedCount}, ` +
            `Updated: ${result.updatedCount}, ` +
            `Skipped: ${result.rowsSkipped}`
          );
        }

        // Archive the original FTP file only after the database commit is saved.
        await retryRemoteArchive({
          remoteFile,
          fingerprint,
          fileState,
          state,
          summary,
          countAsRetry: false,
        });

        // The first archive attempt is recorded separately from later retries.
        if (fileState.completedFingerprint === fingerprint) {
          console.log(
            `Remote FTP file archived successfully: ${remoteFile.name}`
          );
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
