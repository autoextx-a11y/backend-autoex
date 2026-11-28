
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

const validateConfig = () => {
  const required = ["host", "user", "password"];

  const missing = required.filter(
    (key) => !FTP_CONFIG[key]
  );

  if (missing.length) {
    throw new Error(
      `Missing FTP configuration: ${missing.join(", ")}`
    );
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

const listRemoteCsvFiles = async () => {
  const client = await connect();

  try {
    const entries = await client.list(REMOTE_INBOX);

    return entries
      .filter(
        (entry) =>
          entry.type === ftp.FileType.File &&
          entry.name.toLowerCase().endsWith(".csv")
      )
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
    !fileName.toLowerCase().endsWith(".csv")
  ) {
    throw new Error("Invalid remote CSV filename.");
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

    if (stats.size === 0) {
      throw new Error(`Downloaded CSV is empty: ${fileName}`);
    }

    fs.renameSync(temporaryPath, destination);

    return {
      name: fileName,
      path: destination,
      size: stats.size,
    };
  } catch (error) {
    if (fs.existsSync(temporaryPath)) {
      fs.unlinkSync(temporaryPath);
    }

    throw new Error(
      `Could not download ${fileName}: ${error.message}`
    );
  } finally {
    client.close();
  }
};

module.exports = {
  listRemoteCsvFiles,
  downloadRemoteFile,
};
