
require("dotenv").config();

const prisma = require("../src/config/prisma");
const { syncFtpFiles } = require("../src/services/ftpSyncService");

const main = async () => {
  try {
    const result = await syncFtpFiles();

    console.log("FTP synchronization completed.");
    console.log(result);
  } catch (error) {
    console.error("FTP synchronization failed:", error.message);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
};

main();
