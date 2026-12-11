
require("dotenv").config();

const path = require("path");
const { listRemoteCsvFiles, downloadRemoteFile } =
  require("../src/services/ftpService");

async function main() {
  try {
    console.log("Checking SiteGround FTP inbox...");

    const files = await listRemoteCsvFiles();

    if (files.length === 0) {
      console.log("No CSV files found on FTP.");
      return;
    }

    console.log(`Found ${files.length} CSV file(s).`);

    // Download only the first file for this test.
    const selectedFile = files[0];

    const feedDirectory = path.resolve(
      process.cwd(),
      process.env.FEED_DIR || "./feed"
    );

    const localInbox = path.join(feedDirectory, "inbox");

    console.log("\nDownloading:", selectedFile.name);

    const downloaded = await downloadRemoteFile(
      selectedFile.name,
      localInbox
    );

    console.log("\nDOWNLOAD SUCCESSFUL!");
    console.log("File:", downloaded.name);
    console.log("Size:", downloaded.size, "bytes");
    console.log("Saved to:", downloaded.path);

    console.log("\nThe original FTP file has NOT been deleted.");
    console.log("No database import was performed.");
  } catch (error) {
    console.error("\nDOWNLOAD TEST FAILED:");
    console.error(error.message);
    process.exitCode = 1;
  }
}

main();
