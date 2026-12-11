
require("dotenv").config();

const ftp = require("basic-ftp");

async function main() {
  const client = new ftp.Client(30000);
  client.ftp.verbose = false;

  try {
    console.log("Connecting to SiteGround FTP...");

    await client.access({
      host: process.env.FTP_HOST,
      port: Number(process.env.FTP_PORT || 21),
      user: process.env.FTP_USER,
      password: process.env.FTP_PASSWORD,
      secure: String(process.env.FTP_SECURE).toLowerCase() === "true",
      secureOptions: { rejectUnauthorized: true },
    });

    console.log("\nFTP connection successful!");
    console.log("Current FTP directory:", await client.pwd());

    const directories = [
      "/",
      ".",
      process.env.FTP_REMOTE_DIR,
    ];

    for (const directory of directories) {
      console.log(`\n========== DIRECTORY: ${directory} ==========`);

      try {
        const entries = await client.list(directory);

        if (entries.length === 0) {
          console.log("No files or folders found.");
        } else {
          entries.forEach((entry) => {
            console.log(
              `${entry.type === ftp.FileType.Directory ? "[FOLDER]" : "[FILE]"} ${entry.name} | ${entry.size} bytes`
            );
          });
        }
      } catch (error) {
        console.log("Could not list this directory:", error.message);
      }
    }
  } catch (error) {
    console.error("\nFTP TEST FAILED:");
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    client.close();
  }
}

main();
