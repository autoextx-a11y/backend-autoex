
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { parse } = require("csv-parse/sync");

const prisma = require("../config/prisma");
const { mapDealer, mapVehicle } = require("./vehicleMapper");

const FEED_DIR = path.resolve(
  process.cwd(),
  process.env.FEED_DIR || "./feed"
);

const INBOX_DIR = path.join(FEED_DIR, "inbox");
const PROCESSED_DIR = path.join(FEED_DIR, "processed");
const FAILED_DIR = path.join(FEED_DIR, "failed");

const MIN_AGE_SECONDS = Number(process.env.FEED_MIN_AGE_SECONDS || 0);

const FULL_SNAPSHOT =
  String(process.env.FEED_FULL_SNAPSHOT || "false").toLowerCase() === "true";

const ensureFolders = () => {
  [INBOX_DIR, PROCESSED_DIR, FAILED_DIR].forEach((directory) => {
    fs.mkdirSync(directory, { recursive: true });
  });
};

const getDestinationPath = (directory, fileName) => {
  const originalPath = path.join(directory, fileName);

  if (!fs.existsSync(originalPath)) {
    return originalPath;
  }

  const extension = path.extname(fileName);
  const baseName = path.basename(fileName, extension);

  return path.join(
    directory,
    `${baseName}_${Date.now()}${extension}`
  );
};

const moveFile = (sourcePath, destinationDirectory) => {
  fs.mkdirSync(destinationDirectory, { recursive: true });

  const destinationPath = getDestinationPath(
    destinationDirectory,
    path.basename(sourcePath)
  );

  fs.renameSync(sourcePath, destinationPath);

  return destinationPath;
};

const calculateFileHash = (filePath) => {
  const contents = fs.readFileSync(filePath);

  return crypto
    .createHash("sha256")
    .update(contents)
    .digest("hex");
};

const readCsv = (filePath) => {
  const content = fs.readFileSync(filePath).toString("windows-1252");

  return parse(content, {
    columns: true,
    bom: true,
    skip_empty_lines: true,
    trim: true,
    relax_column_count: false,
  });
};

const validateMappedRow = (dealer, vehicle, rowNumber) => {
  const errors = [];

  if (!Number.isInteger(dealer.id)) {
    errors.push("DealerID must be an integer");
  }

  if (!dealer.name || !String(dealer.name).trim()) {
    errors.push("Dealer Name is required");
  }

  if (!vehicle.vin || !String(vehicle.vin).trim()) {
    errors.push("VIN is required");
  }

  if (!Number.isInteger(vehicle.year)) {
    errors.push("Year must be an integer");
  }

  if (!vehicle.make || !String(vehicle.make).trim()) {
    errors.push("Make is required");
  }

  if (!vehicle.model || !String(vehicle.model).trim()) {
    errors.push("Model is required");
  }

  if (errors.length) {
    throw new Error(
      `CSV row ${rowNumber}: ${errors.join("; ")}`
    );
  }
};

// Claim a file hash in PostgreSQL.
// The unique index prevents two processes from claiming the same file.
const claimImport = async (fileName, fileHash) => {
  let existing = await prisma.importRun.findUnique({
    where: { fileHash },
  });

  if (existing) {
    if (existing.status === "SUCCESS") {
      return {
        duplicate: true,
        importRunId: existing.id,
      };
    }

    if (existing.status === "RUNNING") {
      throw new Error(
        `This file is already being imported. ImportRun ID: ${existing.id}`
      );
    }

    if (existing.status !== "FAILED") {
      throw new Error(
        `File hash already exists with status ${existing.status}`
      );
    }

    // Reuse the failed record for a controlled retry.
    const retry = await prisma.importRun.updateMany({
      where: {
        id: existing.id,
        status: "FAILED",
      },
      data: {
        fileName,
        status: "RUNNING",
        startedAt: new Date(),
        finishedAt: null,
        rowsRead: 0,
        rowsSkipped: 0,
        message: "Retry started",
      },
    });

    if (retry.count === 1) {
      return {
        duplicate: false,
        importRunId: existing.id,
      };
    }

    // Another process may have claimed it in the meantime.
    existing = await prisma.importRun.findUnique({
      where: { fileHash },
    });

    if (existing && existing.status === "SUCCESS") {
      return {
        duplicate: true,
        importRunId: existing.id,
      };
    }

    throw new Error("Another process has claimed this file");
  }

  try {
    const created = await prisma.importRun.create({
      data: {
        fileName,
        fileHash,
        status: "RUNNING",
        rowsRead: 0,
        rowsSkipped: 0,
        message: "Import started",
      },
    });

    return {
      duplicate: false,
      importRunId: created.id,
    };
  } catch (error) {
    // A second process may have created this hash first.
    if (error.code === "P2002") {
      existing = await prisma.importRun.findUnique({
        where: { fileHash },
      });

      if (existing && existing.status === "SUCCESS") {
        return {
          duplicate: true,
          importRunId: existing.id,
        };
      }

      throw new Error(
        "Another process is already handling this CSV file"
      );
    }

    throw error;
  }
};

const processFile = async (
  filePath,
  { skipAgeCheck = false } = {}
) => {
  ensureFolders();

  const fileName = path.basename(filePath);

  let importRunId = null;
  let ownsImportRun = false;
  let databaseCommitted = false;
  let alreadyImported = false;

  try {
    if (!fs.existsSync(filePath)) {
      throw new Error(`File not found: ${filePath}`);
    }

    if (!skipAgeCheck) {
      const ageSeconds =
        (Date.now() - fs.statSync(filePath).mtimeMs) / 1000;

      if (ageSeconds < MIN_AGE_SECONDS) {
        throw new Error(
          `File is too recent: ${Math.round(ageSeconds)} seconds`
        );
      }
    }

    // Calculate the hash from the original file bytes.
    const fileHash = calculateFileHash(filePath);

    console.log(`File: ${fileName}`);
    console.log(`SHA-256: ${fileHash}`);

    // Check and claim this exact file before processing it.
    const claim = await claimImport(fileName, fileHash);

    importRunId = claim.importRunId;
    alreadyImported = claim.duplicate;
    ownsImportRun = !claim.duplicate;

    if (claim.duplicate) {
      console.log("Duplicate file detected. Import skipped.");

      const processedPath = moveFile(filePath, PROCESSED_DIR);

      return {
        success: true,
        duplicate: true,
        fileName,
        fileHash,
        processedPath,
      };
    }

    const rows = readCsv(filePath);

    if (rows.length === 0) {
      throw new Error("CSV contains no data rows");
    }

    console.log(`CSV rows found: ${rows.length}`);

    const mappedRows = [];
    const dealerMap = new Map();

    // Map every row. Any mapping failure fails the entire file.
    for (let index = 0; index < rows.length; index++) {
      const rowNumber = index + 2;
      const row = rows[index];

      try {
        const dealer = mapDealer(row);

        const vehicle = mapVehicle(row, dealer.id);

        validateMappedRow(dealer, vehicle, rowNumber);

        const previousDealer = dealerMap.get(dealer.id);

        if (
          previousDealer &&
          previousDealer.name !== dealer.name
        ) {
          throw new Error(
            `Conflicting dealer names for DealerID ${dealer.id}`
          );
        }

        dealerMap.set(dealer.id, dealer);

        mappedRows.push({
          dealer,
          vehicle,
        });
      } catch (error) {
        throw new Error(
          `Unable to process CSV row ${rowNumber}: ${error.message}`
        );
      }
    }

    const uniqueVins = [
      ...new Set(mappedRows.map((item) => item.vehicle.vin)),
    ];

    const existingCars = await prisma.car.findMany({
      where: {
        vin: {
          in: uniqueVins,
        },
      },
      select: {
        vin: true,
      },
    });

    const existingVins = new Set(
      existingCars.map((car) => car.vin)
    );

    const seenVins = new Set();

    let insertedCount = 0;
    let updatedCount = 0;

    for (const item of mappedRows) {
      const vin = item.vehicle.vin;

      if (existingVins.has(vin) || seenVins.has(vin)) {
        updatedCount++;
      } else {
        insertedCount++;
      }

      seenVins.add(vin);
    }

    const dealerIds = [...dealerMap.keys()];

    // All inventory changes and SUCCESS logging commit together.
    await prisma.$transaction(
      async (tx) => {
        for (const dealer of dealerMap.values()) {
          await tx.dealer.upsert({
            where: {
              id: dealer.id,
            },
            update: {
              name: dealer.name,
              address: dealer.address,
              city: dealer.city,
              state: dealer.state,
              zip: dealer.zip,
              phone: dealer.phone,
            },
            create: dealer,
          });
        }

        if (FULL_SNAPSHOT) {
          for (const dealerId of dealerIds) {
            await tx.car.updateMany({
              where: {
                dealerId,
              },
              data: {
                isActive: false,
              },
            });
          }
        }

        // Sequential upserts: duplicate VIN rows are not discarded.
        // The last occurrence of a VIN supplies its final values.
        for (const item of mappedRows) {
          await tx.car.upsert({
            where: {
              vin: item.vehicle.vin,
            },
            update: item.vehicle,
            create: item.vehicle,
          });
        }

        await tx.importRun.update({
          where: {
            id: importRunId,
          },
          data: {
            status: "SUCCESS",
            finishedAt: new Date(),
            rowsRead: rows.length,
            rowsSkipped: 0,
            message:
              `Imported ${rows.length} rows. ` +
              `${insertedCount} inserted, ${updatedCount} updated.`,
          },
        });
      },
      {
        maxWait: 10000,
        timeout: 120000,
      }
    );

    databaseCommitted = true;

    console.log("Database transaction committed successfully.");

    // Archive only after the transaction has committed.
    const processedPath = moveFile(filePath, PROCESSED_DIR);

    return {
      success: true,
      duplicate: false,
      fileName,
      fileHash,
      rowsRead: rows.length,
      rowsSkipped: 0,
      insertedCount,
      updatedCount,
      dealersProcessed: dealerMap.size,
      processedPath,
    };
  } catch (error) {
    console.error(`Import failed for ${fileName}:`, error.message);

    // Only the process that claimed the hash can mark it FAILED.
    // Never change a committed SUCCESS record to FAILED.
    if (
      ownsImportRun &&
      importRunId &&
      !databaseCommitted
    ) {
      try {
        await prisma.importRun.update({
          where: {
            id: importRunId,
          },
          data: {
            status: "FAILED",
            finishedAt: new Date(),
            message: error.message,
          },
        });
      } catch (logError) {
        console.error(
          "Could not update ImportRun:",
          logError.message
        );
      }
    }

    // Do not move an already imported file to FAILED if
    // only its local archive operation failed.
    if (
      !databaseCommitted &&
      !alreadyImported &&
      ownsImportRun &&
      fs.existsSync(filePath)
    ) {
      try {
        const failedPath = moveFile(filePath, FAILED_DIR);
        console.error(`Failed file archived: ${failedPath}`);
      } catch (moveError) {
        console.error(
          "Could not move failed file:",
          moveError.message
        );
      }
    }

    throw error;
  }
};

const run = async () => {
  ensureFolders();

  const files = fs
    .readdirSync(INBOX_DIR)
    .filter((file) => file.toLowerCase().endsWith(".csv"))
    .sort();

  const summary = {
    discovered: files.length,
    imported: 0,
    duplicates: 0,
    failed: 0,
    results: [],
  };

  for (const file of files) {
    const filePath = path.join(INBOX_DIR, file);

    try {
      const result = await processFile(filePath);

      if (result.duplicate) {
        summary.duplicates++;
      } else {
        summary.imported++;
      }

      summary.results.push(result);
    } catch (error) {
      summary.failed++;

      summary.results.push({
        success: false,
        fileName: file,
        error: error.message,
      });
    }
  }

  console.log("========== INVENTORY IMPORT SUMMARY ==========");
  console.log(summary);

  return summary;
};

module.exports = {
  run,
  processFile,
};
