const ftp = require("basic-ftp");
const fs = require("fs");
const path = require("path");

const FTP_CONFIG = {
  host: process.env.FTP_HOST,
  port: Number(process.env.FTP_PORT || 21),
  user: process.env.FTP_USER,
  password: process.env.FTP_PASSWORD,
  secure: String(process.env.FTP_SECURE).toLowerCase() === "true",
  secureOptions: {
    rejectUnauthorized: true,
  },
};

const REMOTE_INBOX = process.env.FTP_REMOTE_DIR || "/";
const REMOTE_PROCESSED = process.env.FTP_REMOTE_PROCESSED_DIR || path.posix.join(REMOTE_INBOX, "processed");
const SUPPORTED_EXTENSIONS = new Set([".csv", ".txt"]);

const isSupportedInventoryFile = (fileName) =>
  SUPPORTED_EXTENSIONS.has(path.posix.extname(String(fileName || "")).toLowerCase());

const validateConfig = () => {
  const required = ["host", "user", "password"];
  const missing = required.filter((key) => !FTP_CONFIG[key]);

  if (missing.length) {
    throw new Error(`Missing FTP configuration: ${missing.join(", ")}`);
  }
};

const connect = async () => {
  validateConfig();
  const client = new ftp.Client(30000);
  client.ftp.verbose = false;

  try {
    await client.access(FTP_CONFIG);
    return client;
  } catch (error) {
    client.close();
    throw new Error(`FTP connection failed: ${error.message}`);
  }
};

// Kept under its existing export name so ftpSyncService.js remains compatible.
// It now returns both .csv and delimited .txt inventory files.
const listRemoteCsvFiles = async () => {
  const client = await connect();

  try {
    const entries = await client.list(REMOTE_INBOX);
    return entries
      .filter((entry) => entry.type === ftp.FileType.File && isSupportedInventoryFile(entry.name))
      .map((entry) => ({
        name: entry.name,
        size: entry.size,
        modifiedAt: entry.modifiedAt || null,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  } finally {
    client.close();
  }
};

const downloadRemoteFile = async (fileName, destinationDirectory) => {
  if (
    typeof fileName !== "string" ||
    path.posix.basename(fileName) !== fileName ||
    fileName.includes("\\") ||
    !isSupportedInventoryFile(fileName)
  ) {
    throw new Error("Invalid remote inventory filename. Only .csv and .txt files are accepted.");
  }

  fs.mkdirSync(destinationDirectory, { recursive: true });
  const destination = path.join(destinationDirectory, fileName);
  const temporaryPath = `${destination}.part`;

  if (fs.existsSync(destination) || fs.existsSync(temporaryPath)) {
    throw new Error(`Local file already exists: ${fileName}`);
  }

  const remotePath = path.posix.join(REMOTE_INBOX, fileName);
  const client = await connect();

  try {
    await client.downloadTo(temporaryPath, remotePath);
    const stats = fs.statSync(temporaryPath);

    if (stats.size === 0) throw new Error(`Downloaded inventory file is empty: ${fileName}`);

    fs.renameSync(temporaryPath, destination);
    return { name: fileName, path: destination, size: stats.size };
  } catch (error) {
    if (fs.existsSync(temporaryPath)) fs.unlinkSync(temporaryPath);
    throw new Error(`Could not download ${fileName}: ${error.message}`);
  } finally {
    client.close();
  }
};


// Move the original FTP file only after PostgreSQL has committed the import.
// A collision in /processed is resolved with a timestamped filename so that
// no earlier source file is overwritten.
const moveRemoteFileToProcessed = async (fileName) => {
  if (
    typeof fileName !== "string" ||
    path.posix.basename(fileName) !== fileName ||
    fileName.includes("\\") ||
    !isSupportedInventoryFile(fileName)
  ) {
    throw new Error("Invalid remote inventory filename for archiving.");
  }

  const processedDirectory = path.posix.normalize(REMOTE_PROCESSED);
  if (!processedDirectory.startsWith("/") || processedDirectory === REMOTE_INBOX) {
    throw new Error("FTP_REMOTE_PROCESSED_DIR must be an absolute directory different from FTP_REMOTE_DIR.");
  }

  const client = await connect();
  try {
    await client.ensureDir(processedDirectory);
    const existing = await client.list(processedDirectory);
    const existingNames = new Set(
      existing.filter((entry) => entry.type === ftp.FileType.File).map((entry) => entry.name)
    );

    let archivedName = fileName;
    if (existingNames.has(archivedName)) {
      const parsed = path.posix.parse(fileName);
      let suffix = Date.now();
      archivedName = `${parsed.name}_${suffix}${parsed.ext}`;
      while (existingNames.has(archivedName)) {
        suffix += 1;
        archivedName = `${parsed.name}_${suffix}${parsed.ext}`;
      }
    }

    const sourcePath = path.posix.join(REMOTE_INBOX, fileName);
    const destinationPath = path.posix.join(processedDirectory, archivedName);
    await client.rename(sourcePath, destinationPath);

    return {
      originalName: fileName,
      archivedName,
      remotePath: destinationPath,
    };
  } catch (error) {
    throw new Error(`Could not archive remote FTP file ${fileName}: ${error.message}`);
  } finally {
    client.close();
  }
};

module.exports = {
  listRemoteCsvFiles,
  downloadRemoteFile,
  moveRemoteFileToProcessed,
};
