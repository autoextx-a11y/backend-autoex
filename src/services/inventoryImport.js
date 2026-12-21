
// const fs = require("fs");
// const path = require("path");
// const crypto = require("crypto");
// const { parse } = require("csv-parse/sync");
// const { TextDecoder } = require("node:util");

// const prisma = require("../config/prisma");
// const {
//   mapDealer,
//   mapVehicle,
//   normalizeFeedMatrix,
//   inferDealerNameFromDescriptions,
//   isValidVin,
//   isPlausibleYear,
// } = require("./vehicleMapper");

// const FEED_DIR = path.resolve(
//   process.cwd(),
//   process.env.FEED_DIR || "./feed"
// );

// const INBOX_DIR = path.join(FEED_DIR, "inbox");
// const PROCESSED_DIR = path.join(FEED_DIR, "processed");
// const FAILED_DIR = path.join(FEED_DIR, "failed");

// const MIN_AGE_SECONDS = Number(process.env.FEED_MIN_AGE_SECONDS || 0);

// const FULL_SNAPSHOT =
//   String(process.env.FEED_FULL_SNAPSHOT || "false").toLowerCase() === "true";

// const ensureFolders = () => {
//   [INBOX_DIR, PROCESSED_DIR, FAILED_DIR].forEach((directory) => {
//     fs.mkdirSync(directory, { recursive: true });
//   });
// };

// const getDestinationPath = (directory, fileName) => {
//   const originalPath = path.join(directory, fileName);

//   if (!fs.existsSync(originalPath)) {
//     return originalPath;
//   }

//   const extension = path.extname(fileName);
//   const baseName = path.basename(fileName, extension);

//   return path.join(
//     directory,
//     `${baseName}_${Date.now()}${extension}`
//   );
// };

// const moveFile = (sourcePath, destinationDirectory) => {
//   fs.mkdirSync(destinationDirectory, { recursive: true });

//   const destinationPath = getDestinationPath(
//     destinationDirectory,
//     path.basename(sourcePath)
//   );

//   fs.renameSync(sourcePath, destinationPath);

//   return destinationPath;
// };

// const calculateFileHash = (filePath) => {
//   const contents = fs.readFileSync(filePath);

//   return crypto
//     .createHash("sha256")
//     .update(contents)
//     .digest("hex");
// };

// /**
//  * Decode CSV bytes without relying on Buffer.toString() encoding aliases.
//  *
//  * Automatic mode supports:
//  * - UTF-8, including UTF-8 BOM
//  * - UTF-16 little-endian / big-endian, including BOM
//  * - BOM-less UTF-16 when the byte pattern is clearly identifiable
//  * - Windows-1252 as a compatibility fallback for many legacy dealer exports
//  *
//  * For a supplier with a known different encoding, set FEED_ENCODING to a
//  * WHATWG TextDecoder encoding label (for example: shift_jis, gbk, big5,
//  * windows-1251). Prefer UTF-8 for new integrations.
//  */
// // Node's TextDecoder implementation may expose ISO-8859-1 behavior for
// // windows-1252 in some server builds. Decode the five-byte punctuation range
// // explicitly so characters such as the em dash are not converted to C1 controls.
// const WINDOWS_1252_SPECIAL = new Map([
//   [0x80, 0x20ac], [0x82, 0x201a], [0x83, 0x0192], [0x84, 0x201e],
//   [0x85, 0x2026], [0x86, 0x2020], [0x87, 0x2021], [0x88, 0x02c6],
//   [0x89, 0x2030], [0x8a, 0x0160], [0x8b, 0x2039], [0x8c, 0x0152],
//   [0x8e, 0x017d], [0x91, 0x2018], [0x92, 0x2019], [0x93, 0x201c],
//   [0x94, 0x201d], [0x95, 0x2022], [0x96, 0x2013], [0x97, 0x2014],
//   [0x98, 0x02dc], [0x99, 0x2122], [0x9a, 0x0161], [0x9b, 0x203a],
//   [0x9c, 0x0153], [0x9e, 0x017e], [0x9f, 0x0178],
// ]);

// const decodeWindows1252 = (buffer) => {
//   const parts = [];
//   const chunkSize = 8192;
//   for (let offset = 0; offset < buffer.length; offset += chunkSize) {
//     const end = Math.min(buffer.length, offset + chunkSize);
//     const codes = new Array(end - offset);
//     for (let index = offset; index < end; index++) {
//       const byte = buffer[index];
//       codes[index - offset] = WINDOWS_1252_SPECIAL.get(byte) || byte;
//     }
//     parts.push(String.fromCharCode(...codes));
//   }
//   return parts.join("");
// };

// const detectBomEncoding = (buffer) => {
//   // Check UTF-32 before UTF-16 because UTF-32 LE begins with the UTF-16 LE BOM.
//   if (
//     buffer.length >= 4 &&
//     ((buffer[0] === 0xff && buffer[1] === 0xfe && buffer[2] === 0x00 && buffer[3] === 0x00) ||
//       (buffer[0] === 0x00 && buffer[1] === 0x00 && buffer[2] === 0xfe && buffer[3] === 0xff))
//   ) {
//     throw new Error(
//       "UTF-32 CSV files are not supported. Please export as UTF-8 or configure the source to provide a supported encoding."
//     );
//   }

//   if (
//     buffer.length >= 3 &&
//     buffer[0] === 0xef &&
//     buffer[1] === 0xbb &&
//     buffer[2] === 0xbf
//   ) {
//     return "utf-8";
//   }

//   if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
//     return "utf-16le";
//   }

//   if (buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff) {
//     return "utf-16be";
//   }

//   return null;
// };

// const detectBomlessUtf16Encoding = (buffer) => {
//   // UTF-16 code units are two bytes. The heuristic is intentionally
//   // conservative to avoid misclassifying ordinary UTF-8 / single-byte CSVs.
//   if (buffer.length < 8 || buffer.length % 2 !== 0) return null;

//   const sampleLength = Math.min(buffer.length, 4096);
//   let evenZeroes = 0;
//   let oddZeroes = 0;
//   let evenPositions = 0;
//   let oddPositions = 0;

//   for (let index = 0; index < sampleLength; index++) {
//     if (index % 2 === 0) {
//       evenPositions++;
//       if (buffer[index] === 0) evenZeroes++;
//     } else {
//       oddPositions++;
//       if (buffer[index] === 0) oddZeroes++;
//     }
//   }

//   const evenRatio = evenZeroes / evenPositions;
//   const oddRatio = oddZeroes / oddPositions;

//   if (oddRatio >= 0.25 && oddRatio >= evenRatio * 3) return "utf-16le";
//   if (evenRatio >= 0.25 && evenRatio >= oddRatio * 3) return "utf-16be";

//   return null;
// };

// const decodeCsvBuffer = (buffer) => {
//   if (!Buffer.isBuffer(buffer)) {
//     throw new TypeError("CSV decoder expected a Buffer");
//   }

//   if (buffer.length === 0) {
//     return { content: "", encoding: "utf-8" };
//   }

//   const decodeStrictly = (encoding) => {
//     try {
//       return new TextDecoder(encoding, { fatal: true }).decode(buffer);
//     } catch (error) {
//       throw new Error(
//         `Could not decode CSV using ${encoding}: ${error.message}. ` +
//           "Check the supplier's file encoding or set FEED_ENCODING to its documented encoding."
//       );
//     }
//   };

//   // A BOM is the most reliable indicator and takes precedence over heuristics.
//   const bomEncoding = detectBomEncoding(buffer);
//   if (bomEncoding) {
//     return {
//       content: decodeStrictly(bomEncoding),
//       encoding: `${bomEncoding} (BOM)`,
//     };
//   }

//   // An explicit setting is useful for feeds from international suppliers.
//   const configuredEncoding = String(process.env.FEED_ENCODING || "auto")
//     .trim()
//     .toLowerCase();

//   if (configuredEncoding && configuredEncoding !== "auto") {
//     if (["windows-1252", "cp1252"].includes(configuredEncoding)) {
//       return {
//         content: decodeWindows1252(buffer),
//         encoding: "windows-1252 (configured)",
//       };
//     }
//     return {
//       content: decodeStrictly(configuredEncoding),
//       encoding: configuredEncoding,
//     };
//   }

//   // Detect common BOM-less UTF-16 files before attempting UTF-8.
//   const utf16Encoding = detectBomlessUtf16Encoding(buffer);
//   if (utf16Encoding) {
//     return {
//       content: decodeStrictly(utf16Encoding),
//       encoding: `${utf16Encoding} (heuristic)`,
//     };
//   }

//   // UTF-8 is the preferred interchange format. Fatal mode prevents silent
//   // replacement characters from corrupting VINs, names, or other field data.
//   try {
//     return {
//       content: new TextDecoder("utf-8", { fatal: true }).decode(buffer),
//       encoding: "utf-8",
//     };
//   } catch {
//     // Windows-1252 is a common legacy encoding for dealer / spreadsheet CSVs.
//     // Decode its punctuation range explicitly for consistent behavior across Node builds.
//     return {
//       content: decodeWindows1252(buffer),
//       encoding: "windows-1252 (fallback)",
//     };
//   }
// };

// const SUPPORTED_DELIMITERS = [",", "\t", "|", ";"];

// const getMostCommonWidth = (matrix) => {
//   const counts = new Map();
//   for (const row of matrix) counts.set(row.length, (counts.get(row.length) || 0) + 1);
//   return [...counts.entries()].sort((a, b) => b[1] - a[1])[0] || [0, 0];
// };

// const detectDelimiter = (content) => {
//   let best = null;

//   for (const delimiter of SUPPORTED_DELIMITERS) {
//     try {
//       const sample = parse(content, {
//         columns: false,
//         bom: true,
//         skip_empty_lines: true,
//         trim: true,
//         delimiter,
//         relax_column_count: true,
//       });
//       const [width, count] = getMostCommonWidth(sample);
//       const consistency = sample.length ? count / sample.length : 0;
//       const score = width > 1 && consistency >= 0.8 ? width * consistency : 0;

//       if (!best || score > best.score) best = { delimiter, score, width, consistency };
//     } catch {
//       // Another supported delimiter may correctly parse this supplier's file.
//     }
//   }

//   if (!best || best.score === 0) {
//     throw new Error(
//       "Could not identify a supported delimiter. Use comma, tab, pipe, or semicolon-delimited CSV/TXT."
//     );
//   }

//   return best.delimiter;
// };

// const readInventoryFile = (filePath) => {
//   const extension = path.extname(filePath).toLowerCase();
//   if (![".csv", ".txt"].includes(extension)) {
//     throw new Error(`Unsupported inventory file extension: ${extension || "(none)"}. Use .csv or .txt.`);
//   }

//   const buffer = fs.readFileSync(filePath);
//   const { content, encoding } = decodeCsvBuffer(buffer);
//   console.log(`File encoding: ${encoding}`);

//   const delimiter = detectDelimiter(content);
//   const matrix = parse(content, {
//     columns: false,
//     bom: true,
//     skip_empty_lines: true,
//     trim: true,
//     delimiter,
//     // Missing trailing optional columns are permitted. Required fields are
//     // validated after mapping, row by row, before the database transaction.
//     relax_column_count: true,
//   });

//   const normalized = normalizeFeedMatrix(matrix);
//   console.log(`Detected delimiter: ${delimiter === "\t" ? "TAB" : JSON.stringify(delimiter)}`);
//   console.log(`Header row detected: ${normalized.headerDetected ? "yes" : "no"}`);
//   console.log(`Feed layout: ${normalized.profile}`);

//   const records = normalized.records.map((record, index) => ({
//     ...record,
//     __sourceRowNumber: index + (normalized.headerDetected ? 2 : 1),
//   }));

//   return {
//     ...normalized,
//     records,
//     encoding,
//     delimiter,
//   };
// };

// const mapAndValidateRows = (feed) => {
//   const dealerNameFallback = inferDealerNameFromDescriptions(feed.records);
//   const mappedRows = [];
//   const dealerMap = new Map();

//   for (const row of feed.records) {
//     const rowNumber = row.__sourceRowNumber;
//     try {
//       const dealer = mapDealer(row, dealerNameFallback);
//       const vehicle = mapVehicle(row, dealer.id);
//       validateMappedRow(dealer, vehicle, rowNumber);

//       const previousDealer = dealerMap.get(dealer.id);
//       if (previousDealer) {
//         if (dealer.name && previousDealer.name && previousDealer.name !== dealer.name) {
//           throw new Error(`Conflicting dealer names for DealerID ${dealer.id}`);
//         }
//         // Keep an available name and contact value if a later row omits it.
//         dealerMap.set(dealer.id, {
//           ...previousDealer,
//           ...Object.fromEntries(Object.entries(dealer).filter(([, value]) => value !== null && value !== undefined && value !== "")),
//         });
//       } else {
//         dealerMap.set(dealer.id, dealer);
//       }
//       mappedRows.push({ dealer, vehicle, rowNumber });
//     } catch (error) {
//       throw new Error(`Unable to process file row ${rowNumber}: ${error.message}`);
//     }
//   }

//   return { mappedRows, dealerMap };
// };

// const validateMappedRow = (dealer, vehicle, rowNumber) => {
//   const errors = [];

//   if (!Number.isInteger(dealer.id)) errors.push("DealerID must be an integer");
//   if (!vehicle.vin || !isValidVin(vehicle.vin)) errors.push("VIN is missing or is not a valid 17-character VIN");
//   if (!Number.isInteger(vehicle.year) || !isPlausibleYear(vehicle.year)) errors.push("Year is missing or invalid");
//   if (!vehicle.make) errors.push("Make is required");
//   if (!vehicle.model) errors.push("Model is required");

//   if (errors.length) throw new Error(`Row ${rowNumber}: ${errors.join("; ")}`);
// };

// const OPTIONAL_VEHICLE_FIELDS = [
//   "stockNumber",
//   "trim",
//   "odometer",
//   "price",
//   "interiorColor",
//   "exteriorColor",
//   "transmission",
//   "bodyStyle",
//   "condition",
//   "certified",
//   "engine",
//   "driveTrain",
//   "fuelType",
//   "carfaxUrl",
//   "description",
//   "equipment",
//   "photos",
//   "photosUpdatedAt",
//   "vdpUrl",
// ];

// const getCreateVehicleData = (vehicle) => ({
//   ...vehicle,
//   certified: vehicle.certified ?? false,
//   equipment: vehicle.equipment || [],
//   photos: vehicle.photos || [],
// });

// // A partial feed must not erase optional data already stored for a vehicle.
// // Values that are absent/blank are omitted from UPDATE; explicit false and 0 remain valid.
// const getUpdateVehicleData = (vehicle) => {
//   const update = {
//     dealerId: vehicle.dealerId,
//     year: vehicle.year,
//     make: vehicle.make,
//     model: vehicle.model,
//     isActive: true,
//     lastSeenAt: new Date(),
//   };

//   for (const field of OPTIONAL_VEHICLE_FIELDS) {
//     const value = vehicle[field];
//     if (value === null || value === undefined) continue;
//     if (Array.isArray(value) && value.length === 0) continue;
//     update[field] = value;
//   }

//   return update;
// };

// const buildDealerUpdateData = (dealer) => {
//   const update = {};
//   for (const field of ["name", "address", "city", "state", "zip", "phone"]) {
//     const value = dealer[field];
//     if (field === "name" && dealer.nameSource === "description") continue;
//     if (value !== null && value !== undefined && value !== "") update[field] = value;
//   }
//   return update;
// };

// // Claim a file hash in PostgreSQL.
// // The unique index prevents two processes from claiming the same file.
// const claimImport = async (fileName, fileHash) => {
//   let existing = await prisma.importRun.findUnique({
//     where: { fileHash },
//   });

//   if (existing) {
//     if (existing.status === "SUCCESS") {
//       return {
//         duplicate: true,
//         importRunId: existing.id,
//       };
//     }

//     if (existing.status === "RUNNING") {
//       throw new Error(
//         `This file is already being imported. ImportRun ID: ${existing.id}`
//       );
//     }

//     if (existing.status !== "FAILED") {
//       throw new Error(
//         `File hash already exists with status ${existing.status}`
//       );
//     }

//     // Reuse the failed record for a controlled retry.
//     const retry = await prisma.importRun.updateMany({
//       where: {
//         id: existing.id,
//         status: "FAILED",
//       },
//       data: {
//         fileName,
//         status: "RUNNING",
//         startedAt: new Date(),
//         finishedAt: null,
//         rowsRead: 0,
//         rowsSkipped: 0,
//         message: "Retry started",
//       },
//     });

//     if (retry.count === 1) {
//       return {
//         duplicate: false,
//         importRunId: existing.id,
//       };
//     }

//     // Another process may have claimed it in the meantime.
//     existing = await prisma.importRun.findUnique({
//       where: { fileHash },
//     });

//     if (existing && existing.status === "SUCCESS") {
//       return {
//         duplicate: true,
//         importRunId: existing.id,
//       };
//     }

//     throw new Error("Another process has claimed this file");
//   }

//   try {
//     const created = await prisma.importRun.create({
//       data: {
//         fileName,
//         fileHash,
//         status: "RUNNING",
//         rowsRead: 0,
//         rowsSkipped: 0,
//         message: "Import started",
//       },
//     });

//     return {
//       duplicate: false,
//       importRunId: created.id,
//     };
//   } catch (error) {
//     // A second process may have created this hash first.
//     if (error.code === "P2002") {
//       existing = await prisma.importRun.findUnique({
//         where: { fileHash },
//       });

//       if (existing && existing.status === "SUCCESS") {
//         return {
//           duplicate: true,
//           importRunId: existing.id,
//         };
//       }

//       throw new Error(
//         "Another process is already handling this CSV file"
//       );
//     }

//     throw error;
//   }
// };

// const processFile = async (
//   filePath,
//   { skipAgeCheck = false } = {}
// ) => {
//   ensureFolders();

//   const fileName = path.basename(filePath);

//   let importRunId = null;
//   let ownsImportRun = false;
//   let databaseCommitted = false;
//   let alreadyImported = false;

//   try {
//     if (!fs.existsSync(filePath)) {
//       throw new Error(`File not found: ${filePath}`);
//     }

//     if (!/\.(?:csv|txt)$/i.test(fileName)) {
//       throw new Error(`Unsupported inventory file type: ${fileName}. Only .csv and .txt are accepted.`);
//     }

//     if (!skipAgeCheck) {
//       const ageSeconds =
//         (Date.now() - fs.statSync(filePath).mtimeMs) / 1000;

//       if (ageSeconds < MIN_AGE_SECONDS) {
//         throw new Error(
//           `File is too recent: ${Math.round(ageSeconds)} seconds`
//         );
//       }
//     }

//     // Calculate the hash from the original file bytes.
//     const fileHash = calculateFileHash(filePath);

//     console.log(`File: ${fileName}`);
//     console.log(`SHA-256: ${fileHash}`);

//     // Check and claim this exact file before processing it.
//     const claim = await claimImport(fileName, fileHash);

//     importRunId = claim.importRunId;
//     alreadyImported = claim.duplicate;
//     ownsImportRun = !claim.duplicate;

//     if (claim.duplicate) {
//       console.log("Duplicate file detected. Import skipped.");

//       const processedPath = moveFile(filePath, PROCESSED_DIR);

//       return {
//         success: true,
//         duplicate: true,
//         fileName,
//         fileHash,
//         processedPath,
//       };
//     }

//     const feed = readInventoryFile(filePath);
//     const rows = feed.records;

//     if (rows.length === 0) throw new Error("Inventory file contains no data rows");

//     console.log(`Inventory data rows found: ${rows.length}`);
//     const { mappedRows, dealerMap } = mapAndValidateRows(feed);
//     const rowsWithPhotos = mappedRows.filter((item) => item.vehicle.photos.length > 0).length;
//     console.log(`Vehicles with image URLs: ${rowsWithPhotos}/${mappedRows.length}`);

//     const uniqueVins = [
//       ...new Set(mappedRows.map((item) => item.vehicle.vin)),
//     ];

//     const existingCars = await prisma.car.findMany({
//       where: {
//         vin: {
//           in: uniqueVins,
//         },
//       },
//     });

//     const existingVins = new Set(
//       existingCars.map((car) => car.vin)
//     );

//     const seenVins = new Set();

//     let insertedCount = 0;
//     let updatedCount = 0;

//     for (const item of mappedRows) {
//       const vin = item.vehicle.vin;

//       if (existingVins.has(vin) || seenVins.has(vin)) {
//         updatedCount++;
//       } else {
//         insertedCount++;
//       }

//       seenVins.add(vin);
//     }

//     const dealerIds = [...dealerMap.keys()];

//     // All inventory changes and SUCCESS logging commit together.
//     await prisma.$transaction(
//       async (tx) => {
//         for (const dealer of dealerMap.values()) {
//           const existingDealer = await tx.dealer.findUnique({
//             where: { id: dealer.id },
//             select: { id: true, name: true },
//           });

//           if (existingDealer) {
//             const updateData = buildDealerUpdateData(dealer);
//             if (Object.keys(updateData).length > 0) {
//               await tx.dealer.update({ where: { id: dealer.id }, data: updateData });
//             }
//           } else {
//             if (!dealer.name) {
//               throw new Error(
//                 `Dealer ${dealer.id} is not in the database and this feed has no dealer name. ` +
//                 "Add DEFAULT_DEALER_NAME to the backend environment or provide a Dealer Name column."
//               );
//             }
//             const { nameSource, ...dealerData } = dealer;
//             await tx.dealer.create({ data: dealerData });
//           }
//         }

//         if (FULL_SNAPSHOT) {
//           for (const dealerId of dealerIds) {
//             await tx.car.updateMany({
//               where: {
//                 dealerId,
//               },
//               data: {
//                 isActive: false,
//               },
//             });
//           }
//         }

//         // Sequential upserts: duplicate VIN rows are not discarded.
//         // The last occurrence of a VIN supplies its final values.
//         for (const item of mappedRows) {
//           await tx.car.upsert({
//             where: { vin: item.vehicle.vin },
//             update: getUpdateVehicleData(item.vehicle),
//             create: getCreateVehicleData(item.vehicle),
//           });
//         }

//         await tx.importRun.update({
//           where: {
//             id: importRunId,
//           },
//           data: {
//             status: "SUCCESS",
//             finishedAt: new Date(),
//             rowsRead: rows.length,
//             rowsSkipped: 0,
//             message:
//               `Imported ${rows.length} rows. ` +
//               `${insertedCount} inserted, ${updatedCount} updated.`,
//           },
//         });
//       },
//       {
//         maxWait: 10000,
//         timeout: 120000,
//       }
//     );

//     databaseCommitted = true;

//     console.log("Database transaction committed successfully.");

//     // Archive only after the transaction has committed.
//     const processedPath = moveFile(filePath, PROCESSED_DIR);

//     return {
//       success: true,
//       duplicate: false,
//       fileName,
//       fileHash,
//       rowsRead: rows.length,
//       rowsSkipped: 0,
//       insertedCount,
//       updatedCount,
//       dealersProcessed: dealerMap.size,
//       processedPath,
//     };
//   } catch (error) {
//     console.error(`Import failed for ${fileName}:`, error.message);

//     // Only the process that claimed the hash can mark it FAILED.
//     // Never change a committed SUCCESS record to FAILED.
//     if (
//       ownsImportRun &&
//       importRunId &&
//       !databaseCommitted
//     ) {
//       try {
//         await prisma.importRun.update({
//           where: {
//             id: importRunId,
//           },
//           data: {
//             status: "FAILED",
//             finishedAt: new Date(),
//             message: error.message,
//           },
//         });
//       } catch (logError) {
//         console.error(
//           "Could not update ImportRun:",
//           logError.message
//         );
//       }
//     }

//     // Do not move an already imported file to FAILED if
//     // only its local archive operation failed.
//     if (
//       !databaseCommitted &&
//       !alreadyImported &&
//       ownsImportRun &&
//       fs.existsSync(filePath)
//     ) {
//       try {
//         const failedPath = moveFile(filePath, FAILED_DIR);
//         console.error(`Failed file archived: ${failedPath}`);
//       } catch (moveError) {
//         console.error(
//           "Could not move failed file:",
//           moveError.message
//         );
//       }
//     }

//     throw error;
//   }
// };

// const run = async () => {
//   ensureFolders();

//   const files = fs
//     .readdirSync(INBOX_DIR)
//     .filter((file) => /\.(?:csv|txt)$/i.test(file))
//     .sort();

//   const summary = {
//     discovered: files.length,
//     imported: 0,
//     duplicates: 0,
//     failed: 0,
//     results: [],
//   };

//   for (const file of files) {
//     const filePath = path.join(INBOX_DIR, file);

//     try {
//       const result = await processFile(filePath);

//       if (result.duplicate) {
//         summary.duplicates++;
//       } else {
//         summary.imported++;
//       }

//       summary.results.push(result);
//     } catch (error) {
//       summary.failed++;

//       summary.results.push({
//         success: false,
//         fileName: file,
//         error: error.message,
//       });
//     }
//   }

//   console.log("========== INVENTORY IMPORT SUMMARY ==========");
//   console.log(summary);

//   return summary;
// };

// module.exports = {
//   run,
//   processFile,
// };
//-------------


// const fs = require("fs");
// const path = require("path");
// const crypto = require("crypto");
// const { parse } = require("csv-parse/sync");
// const { TextDecoder } = require("node:util");

// const prisma = require("../config/prisma");

// const {
//   mapDealer,
//   mapVehicle,
//   normalizeFeedMatrix,
//   inferDealerNameFromDescriptions,
//   isValidVin,
//   isPlausibleYear,
// } = require("./vehicleMapper");

// const TARGET_DEALER_ID = 27952391;

// // A feed must contain at least this proportion of the currently stored
// // AutoEx inventory. This is a safety check, not an expected vehicle count.
// // Override with FEED_MIN_RATIO in the backend environment if necessary.
// const configuredMinFeedRatio = Number(process.env.FEED_MIN_RATIO ?? 0.2);

// const MIN_FEED_RATIO =
//   Number.isFinite(configuredMinFeedRatio) &&
//   configuredMinFeedRatio >= 0 &&
//   configuredMinFeedRatio <= 1
//     ? configuredMinFeedRatio
//     : 0.2;

// const FEED_DIR = path.resolve(
//   process.cwd(),
//   process.env.FEED_DIR || "./feed"
// );

// const INBOX_DIR = path.join(FEED_DIR, "inbox");
// const PROCESSED_DIR = path.join(FEED_DIR, "processed");
// const FAILED_DIR = path.join(FEED_DIR, "failed");

// const MIN_AGE_SECONDS = Number(process.env.FEED_MIN_AGE_SECONDS || 0);

// const ensureFolders = () => {
//   [INBOX_DIR, PROCESSED_DIR, FAILED_DIR].forEach((directory) => {
//     fs.mkdirSync(directory, { recursive: true });
//   });
// };

// const getDestinationPath = (directory, fileName) => {
//   const originalPath = path.join(directory, fileName);

//   if (!fs.existsSync(originalPath)) {
//     return originalPath;
//   }

//   const extension = path.extname(fileName);
//   const baseName = path.basename(fileName, extension);

//   return path.join(
//     directory,
//     `${baseName}_${Date.now()}${extension}`
//   );
// };

// const moveFile = (sourcePath, destinationDirectory) => {
//   fs.mkdirSync(destinationDirectory, { recursive: true });

//   const destinationPath = getDestinationPath(
//     destinationDirectory,
//     path.basename(sourcePath)
//   );

//   fs.renameSync(sourcePath, destinationPath);

//   return destinationPath;
// };

// const calculateFileHash = (filePath) => {
//   const contents = fs.readFileSync(filePath);

//   return crypto
//     .createHash("sha256")
//     .update(contents)
//     .digest("hex");
// };

// /**
//  * Decode CSV bytes without relying on Buffer.toString() encoding aliases.
//  *
//  * Automatic mode supports:
//  * - UTF-8, including UTF-8 BOM
//  * - UTF-16 little-endian / big-endian, including BOM
//  * - BOM-less UTF-16 when the byte pattern is clearly identifiable
//  * - Windows-1252 as a compatibility fallback
//  *
//  * Set FEED_ENCODING for a supplier with a known different encoding.
//  */
// const WINDOWS_1252_SPECIAL = new Map([
//   [0x80, 0x20ac],
//   [0x82, 0x201a],
//   [0x83, 0x0192],
//   [0x84, 0x201e],
//   [0x85, 0x2026],
//   [0x86, 0x2020],
//   [0x87, 0x2021],
//   [0x88, 0x02c6],
//   [0x89, 0x2030],
//   [0x8a, 0x0160],
//   [0x8b, 0x2039],
//   [0x8c, 0x0152],
//   [0x8e, 0x017d],
//   [0x91, 0x2018],
//   [0x92, 0x2019],
//   [0x93, 0x201c],
//   [0x94, 0x201d],
//   [0x95, 0x2022],
//   [0x96, 0x2013],
//   [0x97, 0x2014],
//   [0x98, 0x02dc],
//   [0x99, 0x2122],
//   [0x9a, 0x0161],
//   [0x9b, 0x203a],
//   [0x9c, 0x0153],
//   [0x9e, 0x017e],
//   [0x9f, 0x0178],
// ]);

// const decodeWindows1252 = (buffer) => {
//   const parts = [];
//   const chunkSize = 8192;

//   for (let offset = 0; offset < buffer.length; offset += chunkSize) {
//     const end = Math.min(buffer.length, offset + chunkSize);
//     const codes = new Array(end - offset);

//     for (let index = offset; index < end; index++) {
//       const byte = buffer[index];
//       codes[index - offset] = WINDOWS_1252_SPECIAL.get(byte) || byte;
//     }

//     parts.push(String.fromCharCode(...codes));
//   }

//   return parts.join("");
// };

// const detectBomEncoding = (buffer) => {
//   // Check UTF-32 before UTF-16 because UTF-32 LE begins with UTF-16 LE BOM.
//   if (
//     buffer.length >= 4 &&
//     (
//       (
//         buffer[0] === 0xff &&
//         buffer[1] === 0xfe &&
//         buffer[2] === 0x00 &&
//         buffer[3] === 0x00
//       ) ||
//       (
//         buffer[0] === 0x00 &&
//         buffer[1] === 0x00 &&
//         buffer[2] === 0xfe &&
//         buffer[3] === 0xff
//       )
//     )
//   ) {
//     throw new Error(
//       "UTF-32 CSV files are not supported. Export as UTF-8 or use a supported encoding."
//     );
//   }

//   if (
//     buffer.length >= 3 &&
//     buffer[0] === 0xef &&
//     buffer[1] === 0xbb &&
//     buffer[2] === 0xbf
//   ) {
//     return "utf-8";
//   }

//   if (
//     buffer.length >= 2 &&
//     buffer[0] === 0xff &&
//     buffer[1] === 0xfe
//   ) {
//     return "utf-16le";
//   }

//   if (
//     buffer.length >= 2 &&
//     buffer[0] === 0xfe &&
//     buffer[1] === 0xff
//   ) {
//     return "utf-16be";
//   }

//   return null;
// };

// const detectBomlessUtf16Encoding = (buffer) => {
//   if (buffer.length < 8 || buffer.length % 2 !== 0) {
//     return null;
//   }

//   const sampleLength = Math.min(buffer.length, 4096);

//   let evenZeroes = 0;
//   let oddZeroes = 0;
//   let evenPositions = 0;
//   let oddPositions = 0;

//   for (let index = 0; index < sampleLength; index++) {
//     if (index % 2 === 0) {
//       evenPositions++;

//       if (buffer[index] === 0) {
//         evenZeroes++;
//       }
//     } else {
//       oddPositions++;

//       if (buffer[index] === 0) {
//         oddZeroes++;
//       }
//     }
//   }

//   const evenRatio = evenZeroes / evenPositions;
//   const oddRatio = oddZeroes / oddPositions;

//   if (oddRatio >= 0.25 && oddRatio >= evenRatio * 3) {
//     return "utf-16le";
//   }

//   if (evenRatio >= 0.25 && evenRatio >= oddRatio * 3) {
//     return "utf-16be";
//   }

//   return null;
// };

// const decodeCsvBuffer = (buffer) => {
//   if (!Buffer.isBuffer(buffer)) {
//     throw new TypeError("CSV decoder expected a Buffer");
//   }

//   if (buffer.length === 0) {
//     return {
//       content: "",
//       encoding: "utf-8",
//     };
//   }

//   const decodeStrictly = (encoding) => {
//     try {
//       return new TextDecoder(encoding, {
//         fatal: true,
//       }).decode(buffer);
//     } catch (error) {
//       throw new Error(
//         `Could not decode CSV using ${encoding}: ${error.message}. ` +
//         "Check the supplier's file encoding or set FEED_ENCODING."
//       );
//     }
//   };

//   const bomEncoding = detectBomEncoding(buffer);

//   if (bomEncoding) {
//     return {
//       content: decodeStrictly(bomEncoding),
//       encoding: `${bomEncoding} (BOM)`,
//     };
//   }

//   const configuredEncoding = String(
//     process.env.FEED_ENCODING || "auto"
//   )
//     .trim()
//     .toLowerCase();

//   if (
//     configuredEncoding &&
//     configuredEncoding !== "auto"
//   ) {
//     if (
//       ["windows-1252", "cp1252"].includes(configuredEncoding)
//     ) {
//       return {
//         content: decodeWindows1252(buffer),
//         encoding: "windows-1252 (configured)",
//       };
//     }

//     return {
//       content: decodeStrictly(configuredEncoding),
//       encoding: configuredEncoding,
//     };
//   }

//   const utf16Encoding = detectBomlessUtf16Encoding(buffer);

//   if (utf16Encoding) {
//     return {
//       content: decodeStrictly(utf16Encoding),
//       encoding: `${utf16Encoding} (heuristic)`,
//     };
//   }

//   try {
//     return {
//       content: new TextDecoder("utf-8", {
//         fatal: true,
//       }).decode(buffer),
//       encoding: "utf-8",
//     };
//   } catch {
//     return {
//       content: decodeWindows1252(buffer),
//       encoding: "windows-1252 (fallback)",
//     };
//   }
// };

// const SUPPORTED_DELIMITERS = [",", "\t", "|", ";"];

// const getMostCommonWidth = (matrix) => {
//   const counts = new Map();

//   for (const row of matrix) {
//     counts.set(
//       row.length,
//       (counts.get(row.length) || 0) + 1
//     );
//   }

//   return (
//     [...counts.entries()].sort((a, b) => b[1] - a[1])[0] ||
//     [0, 0]
//   );
// };

// const detectDelimiter = (content) => {
//   let best = null;

//   for (const delimiter of SUPPORTED_DELIMITERS) {
//     try {
//       const sample = parse(content, {
//         columns: false,
//         bom: true,
//         skip_empty_lines: true,
//         trim: true,
//         delimiter,
//         relax_column_count: true,
//       });

//       const [width, count] = getMostCommonWidth(sample);

//       const consistency = sample.length
//         ? count / sample.length
//         : 0;

//       const score =
//         width > 1 && consistency >= 0.8
//           ? width * consistency
//           : 0;

//       if (!best || score > best.score) {
//         best = {
//           delimiter,
//           score,
//           width,
//           consistency,
//         };
//       }
//     } catch {
//       // Try the next supported delimiter.
//     }
//   }

//   if (!best || best.score === 0) {
//     throw new Error(
//       "Could not identify a supported delimiter. Use comma, tab, pipe, or semicolon-delimited CSV/TXT."
//     );
//   }

//   return best.delimiter;
// };

// const readInventoryFile = (filePath) => {
//   const extension = path.extname(filePath).toLowerCase();

//   if (![".csv", ".txt"].includes(extension)) {
//     throw new Error(
//       `Unsupported inventory file extension: ${extension || "(none)"}. Use .csv or .txt.`
//     );
//   }

//   const buffer = fs.readFileSync(filePath);

//   const { content, encoding } = decodeCsvBuffer(buffer);

//   console.log(`File encoding: ${encoding}`);

//   const delimiter = detectDelimiter(content);

//   const matrix = parse(content, {
//     columns: false,
//     bom: true,
//     skip_empty_lines: true,
//     trim: true,
//     delimiter,
//     relax_column_count: true,
//   });

//   const normalized = normalizeFeedMatrix(matrix);

//   console.log(
//     `Detected delimiter: ${
//       delimiter === "\t" ? "TAB" : JSON.stringify(delimiter)
//     }`
//   );

//   console.log(
//     `Header row detected: ${normalized.headerDetected ? "yes" : "no"}`
//   );

//   console.log(`Feed layout: ${normalized.profile}`);

//   const records = normalized.records.map((record, index) => ({
//     ...record,
//     __sourceRowNumber: index + (
//       normalized.headerDetected ? 2 : 1
//     ),
//   }));

//   return {
//     ...normalized,
//     records,
//     encoding,
//     delimiter,
//   };
// };

// const mapAndValidateRows = (feed) => {
//   const dealerNameFallback = inferDealerNameFromDescriptions(
//     feed.records
//   );

//   const mappedRows = [];
//   const dealerMap = new Map();

//   for (const row of feed.records) {
//     const rowNumber = row.__sourceRowNumber;

//     try {
//       const dealer = mapDealer(row, dealerNameFallback);
//       const vehicle = mapVehicle(row, dealer.id);

//       validateMappedRow(dealer, vehicle, rowNumber);

//       const previousDealer = dealerMap.get(dealer.id);

//       if (previousDealer) {
//         if (
//           dealer.name &&
//           previousDealer.name &&
//           previousDealer.name !== dealer.name
//         ) {
//           throw new Error(
//             `Conflicting dealer names for DealerID ${dealer.id}`
//           );
//         }

//         dealerMap.set(dealer.id, {
//           ...previousDealer,
//           ...Object.fromEntries(
//             Object.entries(dealer).filter(
//               ([, value]) =>
//                 value !== null &&
//                 value !== undefined &&
//                 value !== ""
//             )
//           ),
//         });
//       } else {
//         dealerMap.set(dealer.id, dealer);
//       }

//       mappedRows.push({
//         dealer,
//         vehicle,
//         rowNumber,
//       });
//     } catch (error) {
//       throw new Error(
//         `Unable to process file row ${rowNumber}: ${error.message}`
//       );
//     }
//   }

//   return {
//     mappedRows,
//     dealerMap,
//   };
// };

// const validateMappedRow = (dealer, vehicle, rowNumber) => {
//   const errors = [];

//   if (!Number.isInteger(dealer.id)) {
//     errors.push("DealerID must be an integer");
//   }

//   if (!vehicle.vin || !isValidVin(vehicle.vin)) {
//     errors.push(
//       "VIN is missing or is not a valid 17-character VIN"
//     );
//   }

//   if (
//     !Number.isInteger(vehicle.year) ||
//     !isPlausibleYear(vehicle.year)
//   ) {
//     errors.push("Year is missing or invalid");
//   }

//   if (!vehicle.make) {
//     errors.push("Make is required");
//   }

//   if (!vehicle.model) {
//     errors.push("Model is required");
//   }

//   if (errors.length) {
//     throw new Error(
//       `Row ${rowNumber}: ${errors.join("; ")}`
//     );
//   }
// };

// const OPTIONAL_VEHICLE_FIELDS = [
//   "stockNumber",
//   "trim",
//   "odometer",
//   "price",
//   "interiorColor",
//   "exteriorColor",
//   "transmission",
//   "bodyStyle",
//   "condition",
//   "certified",
//   "engine",
//   "driveTrain",
//   "fuelType",
//   "carfaxUrl",
//   "description",
//   "equipment",
//   "photos",
//   "photosUpdatedAt",
//   "vdpUrl",
// ];

// const getCreateVehicleData = (vehicle) => ({
//   ...vehicle,
//   certified: vehicle.certified ?? false,
//   equipment: vehicle.equipment || [],
//   photos: vehicle.photos || [],
// });

// // Preserve existing optional values when the feed sends blank or missing data.
// // Explicit false and 0 are still valid values and will be updated.
// const getUpdateVehicleData = (vehicle) => {
//   const update = {
//     dealerId: vehicle.dealerId,
//     year: vehicle.year,
//     make: vehicle.make,
//     model: vehicle.model,
//     isActive: true,
//     lastSeenAt: new Date(),
//   };

//   for (const field of OPTIONAL_VEHICLE_FIELDS) {
//     const value = vehicle[field];

//     if (value === null || value === undefined) {
//       continue;
//     }

//     if (Array.isArray(value) && value.length === 0) {
//       continue;
//     }

//     update[field] = value;
//   }

//   return update;
// };

// const buildDealerUpdateData = (dealer) => {
//   const update = {};

//   for (const field of [
//     "name",
//     "address",
//     "city",
//     "state",
//     "zip",
//     "phone",
//   ]) {
//     const value = dealer[field];

//     if (
//       field === "name" &&
//       dealer.nameSource === "description"
//     ) {
//       continue;
//     }

//     if (
//       value !== null &&
//       value !== undefined &&
//       value !== ""
//     ) {
//       update[field] = value;
//     }
//   }

//   return update;
// };

// // Claim a file hash in PostgreSQL.
// // The unique index prevents two processes from claiming the same file.
// const claimImport = async (fileName, fileHash) => {
//   let existing = await prisma.importRun.findUnique({
//     where: {
//       fileHash,
//     },
//   });

//   if (existing) {
//     if (existing.status === "SUCCESS") {
//       return {
//         duplicate: true,
//         importRunId: existing.id,
//       };
//     }

//     if (existing.status === "RUNNING") {
//       throw new Error(
//         `This file is already being imported. ImportRun ID: ${existing.id}`
//       );
//     }

//     if (existing.status !== "FAILED") {
//       throw new Error(
//         `File hash already exists with status ${existing.status}`
//       );
//     }

//     const retry = await prisma.importRun.updateMany({
//       where: {
//         id: existing.id,
//         status: "FAILED",
//       },
//       data: {
//         fileName,
//         status: "RUNNING",
//         startedAt: new Date(),
//         finishedAt: null,
//         rowsRead: 0,
//         rowsSkipped: 0,
//         message: "Retry started",
//       },
//     });

//     if (retry.count === 1) {
//       return {
//         duplicate: false,
//         importRunId: existing.id,
//       };
//     }

//     existing = await prisma.importRun.findUnique({
//       where: {
//         fileHash,
//       },
//     });

//     if (existing && existing.status === "SUCCESS") {
//       return {
//         duplicate: true,
//         importRunId: existing.id,
//       };
//     }

//     throw new Error(
//       "Another process has claimed this file"
//     );
//   }

//   try {
//     const created = await prisma.importRun.create({
//       data: {
//         fileName,
//         fileHash,
//         status: "RUNNING",
//         rowsRead: 0,
//         rowsSkipped: 0,
//         message: "Import started",
//       },
//     });

//     return {
//       duplicate: false,
//       importRunId: created.id,
//     };
//   } catch (error) {
//     if (error.code === "P2002") {
//       existing = await prisma.importRun.findUnique({
//         where: {
//           fileHash,
//         },
//       });

//       if (existing && existing.status === "SUCCESS") {
//         return {
//           duplicate: true,
//           importRunId: existing.id,
//         };
//       }

//       throw new Error(
//         "Another process is already handling this CSV file"
//       );
//     }

//     throw error;
//   }
// };

// /**
//  * Validate that the feed is exclusively for AutoEx.
//  *
//  * This prevents a multi-dealer file from accidentally triggering
//  * deletion or updates outside the intended dealer.
//  */
// const validateTargetDealerFeed = (dealerMap) => {
//   if (
//     dealerMap.size !== 1 ||
//     !dealerMap.has(TARGET_DEALER_ID)
//   ) {
//     const dealerIds = [...dealerMap.keys()].join(", ") || "none";

//     throw new Error(
//       `Inventory synchronization rejected. Expected a feed exclusively for AutoEx dealer ${TARGET_DEALER_ID}, but found dealer IDs: ${dealerIds}. No inventory was changed.`
//     );
//   }
// };

// /**
//  * Check that the feed is not suspiciously small compared with
//  * the currently stored AutoEx inventory.
//  */
// const validateFeedCompleteness = (
//   incomingVehicleCount,
//   existingVehicleCount
// ) => {
//   if (incomingVehicleCount < 1) {
//     throw new Error(
//       "Inventory synchronization rejected because the feed contains no valid unique VINs."
//     );
//   }

//   if (existingVehicleCount < 1) {
//     return;
//   }

//   const minimumAllowedCount = Math.ceil(
//     existingVehicleCount * MIN_FEED_RATIO
//   );

//   if (incomingVehicleCount < minimumAllowedCount) {
//     throw new Error(
//       `Inventory synchronization rejected by the completeness safeguard. The database currently contains ${existingVehicleCount} AutoEx vehicles, but the feed contains only ${incomingVehicleCount} unique VINs. The configured minimum is ${minimumAllowedCount} (${MIN_FEED_RATIO * 100}% of current inventory). No inventory was changed.`
//     );
//   }
// };

// const processFile = async (
//   filePath,
//   { skipAgeCheck = false } = {}
// ) => {
//   ensureFolders();

//   const fileName = path.basename(filePath);

//   let importRunId = null;
//   let ownsImportRun = false;
//   let databaseCommitted = false;
//   let alreadyImported = false;

//   try {
//     if (!fs.existsSync(filePath)) {
//       throw new Error(`File not found: ${filePath}`);
//     }

//     if (!/\.(?:csv|txt)$/i.test(fileName)) {
//       throw new Error(
//         `Unsupported inventory file type: ${fileName}. Only .csv and .txt are accepted.`
//       );
//     }

//     if (!skipAgeCheck) {
//       const ageSeconds =
//         (Date.now() - fs.statSync(filePath).mtimeMs) / 1000;

//       if (ageSeconds < MIN_AGE_SECONDS) {
//         throw new Error(
//           `File is too recent: ${Math.round(ageSeconds)} seconds`
//         );
//       }
//     }

//     const fileHash = calculateFileHash(filePath);

//     console.log(`File: ${fileName}`);
//     console.log(`SHA-256: ${fileHash}`);

//     const claim = await claimImport(fileName, fileHash);

//     importRunId = claim.importRunId;
//     alreadyImported = claim.duplicate;
//     ownsImportRun = !claim.duplicate;

//     if (claim.duplicate) {
//       console.log(
//         "Duplicate file detected. Import skipped."
//       );

//       const processedPath = moveFile(
//         filePath,
//         PROCESSED_DIR
//       );

//       return {
//         success: true,
//         duplicate: true,
//         fileName,
//         fileHash,
//         processedPath,
//       };
//     }

//     const feed = readInventoryFile(filePath);
//     const rows = feed.records;

//     if (rows.length === 0) {
//       throw new Error(
//         "Inventory file contains no data rows"
//       );
//     }

//     console.log(
//       `Inventory data rows found: ${rows.length}`
//     );

//     const { mappedRows, dealerMap } =
//       mapAndValidateRows(feed);

//     // Do not allow a feed for another dealer or a combined
//     // multi-dealer feed to trigger AutoEx inventory synchronization.
//     validateTargetDealerFeed(dealerMap);

//     const rowsWithPhotos = mappedRows.filter(
//       (item) =>
//         Array.isArray(item.vehicle.photos) &&
//         item.vehicle.photos.length > 0
//     ).length;

//     console.log(
//       `Vehicles with image URLs: ${rowsWithPhotos}/${mappedRows.length}`
//     );

//     const uniqueVins = [
//       ...new Set(
//         mappedRows.map((item) => item.vehicle.vin)
//       ),
//     ];

//     if (uniqueVins.length === 0) {
//       throw new Error(
//         "Inventory feed contains no unique VINs. No inventory was changed."
//       );
//     }

//     // Check the existing AutoEx inventory before any transaction.
//     const existingVehicleCount = await prisma.car.count({
//       where: {
//         dealerId: TARGET_DEALER_ID,
//       },
//     });

//     validateFeedCompleteness(
//       uniqueVins.length,
//       existingVehicleCount
//     );

//     // Find all existing records matching incoming VINs.
//     // VIN is globally unique, so verify ownership before upserting.
//     const existingCars = await prisma.car.findMany({
//       where: {
//         vin: {
//           in: uniqueVins,
//         },
//       },
//       select: {
//         vin: true,
//         dealerId: true,
//       },
//     });

//     const conflictingCars = existingCars.filter(
//       (car) => car.dealerId !== TARGET_DEALER_ID
//     );

//     if (conflictingCars.length > 0) {
//       const conflictingVins = conflictingCars
//         .map((car) => car.vin)
//         .join(", ");

//       throw new Error(
//         `Inventory synchronization rejected. These VINs already belong to another dealer: ${conflictingVins}. No inventory was changed.`
//       );
//     }

//     const existingVins = new Set(
//       existingCars.map((car) => car.vin)
//     );

//     const seenVins = new Set();

//     let insertedCount = 0;
//     let updatedCount = 0;
//     let deletedCount = 0;

//     for (const item of mappedRows) {
//       const vin = item.vehicle.vin;

//       if (
//         existingVins.has(vin) ||
//         seenVins.has(vin)
//       ) {
//         updatedCount++;
//       } else {
//         insertedCount++;
//       }

//       seenVins.add(vin);
//     }

//     // All inventory updates, permanent deletions, and SUCCESS
//     // logging are committed together in this transaction.
//     await prisma.$transaction(
//       async (tx) => {
//         // Update or create the AutoEx dealer record.
//         for (const dealer of dealerMap.values()) {
//           const existingDealer =
//             await tx.dealer.findUnique({
//               where: {
//                 id: TARGET_DEALER_ID,
//               },
//               select: {
//                 id: true,
//                 name: true,
//               },
//             });

//           if (existingDealer) {
//             const updateData =
//               buildDealerUpdateData(dealer);

//             if (Object.keys(updateData).length > 0) {
//               await tx.dealer.update({
//                 where: {
//                   id: TARGET_DEALER_ID,
//                 },
//                 data: updateData,
//               });
//             }
//           } else {
//             if (!dealer.name) {
//               throw new Error(
//                 `Dealer ${TARGET_DEALER_ID} is not in the database and this feed has no dealer name. Add DEFAULT_DEALER_NAME to the backend environment or provide a Dealer Name column.`
//               );
//             }

//             const { nameSource, ...dealerData } = dealer;

//             await tx.dealer.create({
//               data: dealerData,
//             });
//           }
//         }

//         // Upsert every vehicle present in the latest feed.
//         // Existing VINs are updated; new VINs are inserted.
//         // Duplicate VIN rows are processed sequentially, so the
//         // last occurrence supplies the final values.
//         for (const item of mappedRows) {
//           await tx.car.upsert({
//             where: {
//               vin: item.vehicle.vin,
//             },
//             update: getUpdateVehicleData(
//               item.vehicle
//             ),
//             create: getCreateVehicleData(
//               item.vehicle
//             ),
//           });
//         }

//         // Permanently delete AutoEx vehicles whose VINs are
//         // absent from this validated complete feed.
//         //
//         // IMPORTANT:
//         // - dealerId limits deletion exclusively to AutoEx.
//         // - notIn preserves every VIN in the latest feed.
//         // - uniqueVins is guaranteed nonempty above.
//         const deletionResult = await tx.car.deleteMany({
//           where: {
//             dealerId: TARGET_DEALER_ID,
//             vin: {
//               notIn: uniqueVins,
//             },
//           },
//         });

//         deletedCount = deletionResult.count;

//         // Mark the import successful in the same transaction.
//         await tx.importRun.update({
//           where: {
//             id: importRunId,
//           },
//           data: {
//             status: "SUCCESS",
//             finishedAt: new Date(),
//             rowsRead: rows.length,
//             rowsSkipped: 0,
//             message:
//               `Imported ${rows.length} rows. ` +
//               `${insertedCount} inserted, ` +
//               `${updatedCount} updated, ` +
//               `${deletedCount} permanently deleted.`,
//           },
//         });
//       },
//       {
//         maxWait: 10000,
//         timeout: 120000,
//       }
//     );

//     databaseCommitted = true;

//     console.log(
//       "Database transaction committed successfully."
//     );

//     console.log(
//       `AutoEx inventory synchronized. Inserted: ${insertedCount}, Updated: ${updatedCount}, Permanently deleted: ${deletedCount}.`
//     );

//     // Archive only after the transaction has committed.
//     const processedPath = moveFile(
//       filePath,
//       PROCESSED_DIR
//     );

//     return {
//       success: true,
//       duplicate: false,
//       fileName,
//       fileHash,
//       rowsRead: rows.length,
//       rowsSkipped: 0,
//       insertedCount,
//       updatedCount,
//       deletedCount,
//       dealersProcessed: dealerMap.size,
//       dealerId: TARGET_DEALER_ID,
//       processedPath,
//     };
//   } catch (error) {
//     console.error(
//       `Import failed for ${fileName}:`,
//       error.message
//     );

//     // Only the process that claimed the hash can mark it FAILED.
//     // Never change a committed SUCCESS record to FAILED.
//     if (
//       ownsImportRun &&
//       importRunId &&
//       !databaseCommitted
//     ) {
//       try {
//         await prisma.importRun.update({
//           where: {
//             id: importRunId,
//           },
//           data: {
//             status: "FAILED",
//             finishedAt: new Date(),
//             message: error.message,
//           },
//         });
//       } catch (logError) {
//         console.error(
//           "Could not update ImportRun:",
//           logError.message
//         );
//       }
//     }

//     // Do not move an already imported file to FAILED if
//     // only its local archive operation failed.
//     if (
//       !databaseCommitted &&
//       !alreadyImported &&
//       ownsImportRun &&
//       fs.existsSync(filePath)
//     ) {
//       try {
//         const failedPath = moveFile(
//           filePath,
//           FAILED_DIR
//         );

//         console.error(
//           `Failed file archived: ${failedPath}`
//         );
//       } catch (moveError) {
//         console.error(
//           "Could not move failed file:",
//           moveError.message
//         );
//       }
//     }

//     throw error;
//   }
// };

// const run = async () => {
//   ensureFolders();

//   const files = fs
//     .readdirSync(INBOX_DIR)
//     .filter((file) => /\.(?:csv|txt)$/i.test(file))
//     .sort();

//   const summary = {
//     discovered: files.length,
//     imported: 0,
//     duplicates: 0,
//     failed: 0,
//     results: [],
//   };

//   for (const file of files) {
//     const filePath = path.join(INBOX_DIR, file);

//     try {
//       const result = await processFile(filePath);

//       if (result.duplicate) {
//         summary.duplicates++;
//       } else {
//         summary.imported++;
//       }

//       summary.results.push(result);
//     } catch (error) {
//       summary.failed++;

//       summary.results.push({
//         success: false,
//         fileName: file,
//         error: error.message,
//       });
//     }
//   }

//   console.log(
//     "========== INVENTORY IMPORT SUMMARY =========="
//   );

//   console.log(summary);

//   return summary;
// };

// module.exports = {
//   run,
//   processFile,
// };
//------------------
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { parse } = require("csv-parse/sync");
const { TextDecoder } = require("node:util");

const prisma = require("../config/prisma");

const {
  mapDealer,
  mapVehicle,
  normalizeFeedMatrix,
  inferDealerNameFromDescriptions,
  isValidVin,
  isPlausibleYear,
} = require("./vehicleMapper");

// The latest validated feed is the global inventory snapshot. Dealer IDs in
// the feed are authoritative; no single dealer ID is hard-coded.
// FEED_MIN_RATIO protects against accidentally replacing inventory with a
// suspiciously small or incomplete feed.
const configuredMinFeedRatio = Number(process.env.FEED_MIN_RATIO ?? 0.2);

const MIN_FEED_RATIO =
  Number.isFinite(configuredMinFeedRatio) &&
  configuredMinFeedRatio >= 0 &&
  configuredMinFeedRatio <= 1
    ? configuredMinFeedRatio
    : 0.2;

const FEED_DIR = path.resolve(
  process.cwd(),
  process.env.FEED_DIR || "./feed"
);

const INBOX_DIR = path.join(FEED_DIR, "inbox");
const PROCESSED_DIR = path.join(FEED_DIR, "processed");
const FAILED_DIR = path.join(FEED_DIR, "failed");

const MIN_AGE_SECONDS = Number(process.env.FEED_MIN_AGE_SECONDS || 0);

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

/**
 * Decode CSV bytes without relying on Buffer.toString() encoding aliases.
 *
 * Automatic mode supports:
 * - UTF-8, including UTF-8 BOM
 * - UTF-16 little-endian / big-endian, including BOM
 * - BOM-less UTF-16 when the byte pattern is clearly identifiable
 * - Windows-1252 as a compatibility fallback
 *
 * Set FEED_ENCODING for a supplier with a known different encoding.
 */
const WINDOWS_1252_SPECIAL = new Map([
  [0x80, 0x20ac],
  [0x82, 0x201a],
  [0x83, 0x0192],
  [0x84, 0x201e],
  [0x85, 0x2026],
  [0x86, 0x2020],
  [0x87, 0x2021],
  [0x88, 0x02c6],
  [0x89, 0x2030],
  [0x8a, 0x0160],
  [0x8b, 0x2039],
  [0x8c, 0x0152],
  [0x8e, 0x017d],
  [0x91, 0x2018],
  [0x92, 0x2019],
  [0x93, 0x201c],
  [0x94, 0x201d],
  [0x95, 0x2022],
  [0x96, 0x2013],
  [0x97, 0x2014],
  [0x98, 0x02dc],
  [0x99, 0x2122],
  [0x9a, 0x0161],
  [0x9b, 0x203a],
  [0x9c, 0x0153],
  [0x9e, 0x017e],
  [0x9f, 0x0178],
]);

const decodeWindows1252 = (buffer) => {
  const parts = [];
  const chunkSize = 8192;

  for (let offset = 0; offset < buffer.length; offset += chunkSize) {
    const end = Math.min(buffer.length, offset + chunkSize);
    const codes = new Array(end - offset);

    for (let index = offset; index < end; index++) {
      const byte = buffer[index];
      codes[index - offset] = WINDOWS_1252_SPECIAL.get(byte) || byte;
    }

    parts.push(String.fromCharCode(...codes));
  }

  return parts.join("");
};

const detectBomEncoding = (buffer) => {
  // Check UTF-32 before UTF-16 because UTF-32 LE begins with UTF-16 LE BOM.
  if (
    buffer.length >= 4 &&
    (
      (
        buffer[0] === 0xff &&
        buffer[1] === 0xfe &&
        buffer[2] === 0x00 &&
        buffer[3] === 0x00
      ) ||
      (
        buffer[0] === 0x00 &&
        buffer[1] === 0x00 &&
        buffer[2] === 0xfe &&
        buffer[3] === 0xff
      )
    )
  ) {
    throw new Error(
      "UTF-32 CSV files are not supported. Export as UTF-8 or use a supported encoding."
    );
  }

  if (
    buffer.length >= 3 &&
    buffer[0] === 0xef &&
    buffer[1] === 0xbb &&
    buffer[2] === 0xbf
  ) {
    return "utf-8";
  }

  if (
    buffer.length >= 2 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xfe
  ) {
    return "utf-16le";
  }

  if (
    buffer.length >= 2 &&
    buffer[0] === 0xfe &&
    buffer[1] === 0xff
  ) {
    return "utf-16be";
  }

  return null;
};

const detectBomlessUtf16Encoding = (buffer) => {
  if (buffer.length < 8 || buffer.length % 2 !== 0) {
    return null;
  }

  const sampleLength = Math.min(buffer.length, 4096);

  let evenZeroes = 0;
  let oddZeroes = 0;
  let evenPositions = 0;
  let oddPositions = 0;

  for (let index = 0; index < sampleLength; index++) {
    if (index % 2 === 0) {
      evenPositions++;

      if (buffer[index] === 0) {
        evenZeroes++;
      }
    } else {
      oddPositions++;

      if (buffer[index] === 0) {
        oddZeroes++;
      }
    }
  }

  const evenRatio = evenZeroes / evenPositions;
  const oddRatio = oddZeroes / oddPositions;

  if (oddRatio >= 0.25 && oddRatio >= evenRatio * 3) {
    return "utf-16le";
  }

  if (evenRatio >= 0.25 && evenRatio >= oddRatio * 3) {
    return "utf-16be";
  }

  return null;
};

const decodeCsvBuffer = (buffer) => {
  if (!Buffer.isBuffer(buffer)) {
    throw new TypeError("CSV decoder expected a Buffer");
  }

  if (buffer.length === 0) {
    return {
      content: "",
      encoding: "utf-8",
    };
  }

  const decodeStrictly = (encoding) => {
    try {
      return new TextDecoder(encoding, {
        fatal: true,
      }).decode(buffer);
    } catch (error) {
      throw new Error(
        `Could not decode CSV using ${encoding}: ${error.message}. ` +
        "Check the supplier's file encoding or set FEED_ENCODING."
      );
    }
  };

  const bomEncoding = detectBomEncoding(buffer);

  if (bomEncoding) {
    return {
      content: decodeStrictly(bomEncoding),
      encoding: `${bomEncoding} (BOM)`,
    };
  }

  const configuredEncoding = String(
    process.env.FEED_ENCODING || "auto"
  )
    .trim()
    .toLowerCase();

  if (
    configuredEncoding &&
    configuredEncoding !== "auto"
  ) {
    if (
      ["windows-1252", "cp1252"].includes(configuredEncoding)
    ) {
      return {
        content: decodeWindows1252(buffer),
        encoding: "windows-1252 (configured)",
      };
    }

    return {
      content: decodeStrictly(configuredEncoding),
      encoding: configuredEncoding,
    };
  }

  const utf16Encoding = detectBomlessUtf16Encoding(buffer);

  if (utf16Encoding) {
    return {
      content: decodeStrictly(utf16Encoding),
      encoding: `${utf16Encoding} (heuristic)`,
    };
  }

  try {
    return {
      content: new TextDecoder("utf-8", {
        fatal: true,
      }).decode(buffer),
      encoding: "utf-8",
    };
  } catch {
    return {
      content: decodeWindows1252(buffer),
      encoding: "windows-1252 (fallback)",
    };
  }
};

const SUPPORTED_DELIMITERS = [",", "\t", "|", ";"];

const getMostCommonWidth = (matrix) => {
  const counts = new Map();

  for (const row of matrix) {
    counts.set(
      row.length,
      (counts.get(row.length) || 0) + 1
    );
  }

  return (
    [...counts.entries()].sort((a, b) => b[1] - a[1])[0] ||
    [0, 0]
  );
};

const detectDelimiter = (content) => {
  let best = null;

  for (const delimiter of SUPPORTED_DELIMITERS) {
    try {
      const sample = parse(content, {
        columns: false,
        bom: true,
        skip_empty_lines: true,
        trim: true,
        delimiter,
        relax_column_count: true,
      });

      const [width, count] = getMostCommonWidth(sample);

      const consistency = sample.length
        ? count / sample.length
        : 0;

      const score =
        width > 1 && consistency >= 0.8
          ? width * consistency
          : 0;

      if (!best || score > best.score) {
        best = {
          delimiter,
          score,
          width,
          consistency,
        };
      }
    } catch {
      // Try the next supported delimiter.
    }
  }

  if (!best || best.score === 0) {
    throw new Error(
      "Could not identify a supported delimiter. Use comma, tab, pipe, or semicolon-delimited CSV/TXT."
    );
  }

  return best.delimiter;
};

const readInventoryFile = (filePath) => {
  const extension = path.extname(filePath).toLowerCase();

  if (![".csv", ".txt"].includes(extension)) {
    throw new Error(
      `Unsupported inventory file extension: ${extension || "(none)"}. Use .csv or .txt.`
    );
  }

  const buffer = fs.readFileSync(filePath);

  const { content, encoding } = decodeCsvBuffer(buffer);

  console.log(`File encoding: ${encoding}`);

  const delimiter = detectDelimiter(content);

  const matrix = parse(content, {
    columns: false,
    bom: true,
    skip_empty_lines: true,
    trim: true,
    delimiter,
    relax_column_count: true,
  });

  const normalized = normalizeFeedMatrix(matrix);

  console.log(
    `Detected delimiter: ${
      delimiter === "\t" ? "TAB" : JSON.stringify(delimiter)
    }`
  );

  console.log(
    `Header row detected: ${normalized.headerDetected ? "yes" : "no"}`
  );

  console.log(`Feed layout: ${normalized.profile}`);

  const records = normalized.records.map((record, index) => ({
    ...record,
    __sourceRowNumber: index + (
      normalized.headerDetected ? 2 : 1
    ),
  }));

  return {
    ...normalized,
    records,
    encoding,
    delimiter,
  };
};

const mapAndValidateRows = (feed) => {
  const dealerNameFallback = inferDealerNameFromDescriptions(
    feed.records
  );

  const mappedRows = [];
  const dealerMap = new Map();

  for (const row of feed.records) {
    const rowNumber = row.__sourceRowNumber;

    try {
      const dealer = mapDealer(row, dealerNameFallback);
      const vehicle = mapVehicle(row, dealer.id);

      validateMappedRow(dealer, vehicle, rowNumber);

      const existingVinRow = mappedRows.find(
        (item) => item.vehicle.vin === vehicle.vin
      );

      if (existingVinRow && existingVinRow.vehicle.dealerId !== vehicle.dealerId) {
        throw new Error(
          `VIN ${vehicle.vin} is assigned to more than one dealer in this feed (rows ${existingVinRow.rowNumber} and ${rowNumber}).`
        );
      }

      const previousDealer = dealerMap.get(dealer.id);

      if (previousDealer) {
        if (
          dealer.name &&
          previousDealer.name &&
          previousDealer.name !== dealer.name
        ) {
          throw new Error(
            `Conflicting dealer names for DealerID ${dealer.id}`
          );
        }

        dealerMap.set(dealer.id, {
          ...previousDealer,
          ...Object.fromEntries(
            Object.entries(dealer).filter(
              ([, value]) =>
                value !== null &&
                value !== undefined &&
                value !== ""
            )
          ),
        });
      } else {
        dealerMap.set(dealer.id, dealer);
      }

      mappedRows.push({
        dealer,
        vehicle,
        rowNumber,
      });
    } catch (error) {
      throw new Error(
        `Unable to process file row ${rowNumber}: ${error.message}`
      );
    }
  }

  return {
    mappedRows,
    dealerMap,
  };
};

const validateMappedRow = (dealer, vehicle, rowNumber) => {
  const errors = [];

  if (!Number.isInteger(dealer.id)) {
    errors.push("DealerID must be an integer");
  }

  if (!vehicle.vin || !isValidVin(vehicle.vin)) {
    errors.push(
      "VIN is missing or is not a valid 17-character VIN"
    );
  }

  if (
    !Number.isInteger(vehicle.year) ||
    !isPlausibleYear(vehicle.year)
  ) {
    errors.push("Year is missing or invalid");
  }

  if (!vehicle.make) {
    errors.push("Make is required");
  }

  if (!vehicle.model) {
    errors.push("Model is required");
  }

  if (errors.length) {
    throw new Error(
      `Row ${rowNumber}: ${errors.join("; ")}`
    );
  }
};

const OPTIONAL_VEHICLE_FIELDS = [
  "stockNumber",
  "trim",
  "odometer",
  "price",
  "interiorColor",
  "exteriorColor",
  "transmission",
  "bodyStyle",
  "condition",
  "certified",
  "engine",
  "driveTrain",
  "fuelType",
  "carfaxUrl",
  "description",
  "equipment",
  "photos",
  "photosUpdatedAt",
  "vdpUrl",
];

const getCreateVehicleData = (vehicle) => ({
  ...vehicle,
  certified: vehicle.certified ?? false,
  equipment: vehicle.equipment || [],
  photos: vehicle.photos || [],
});

// Preserve existing optional values when the feed sends blank or missing data.
// Explicit false and 0 are still valid values and will be updated.
const getUpdateVehicleData = (vehicle) => {
  const update = {
    dealerId: vehicle.dealerId,
    year: vehicle.year,
    make: vehicle.make,
    model: vehicle.model,
    isActive: true,
    lastSeenAt: new Date(),
  };

  for (const field of OPTIONAL_VEHICLE_FIELDS) {
    const value = vehicle[field];

    if (value === null || value === undefined) {
      continue;
    }

    if (Array.isArray(value) && value.length === 0) {
      continue;
    }

    update[field] = value;
  }

  return update;
};

const buildDealerUpdateData = (dealer) => {
  const update = {};

  for (const field of [
    "name",
    "address",
    "city",
    "state",
    "zip",
    "phone",
  ]) {
    const value = dealer[field];

    if (
      field === "name" &&
      dealer.nameSource === "description"
    ) {
      continue;
    }

    if (
      value !== null &&
      value !== undefined &&
      value !== ""
    ) {
      update[field] = value;
    }
  }

  return update;
};

// Claim a file hash in PostgreSQL.
// The unique index prevents two processes from claiming the same file.
const claimImport = async (fileName, fileHash) => {
  let existing = await prisma.importRun.findUnique({
    where: {
      fileHash,
    },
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

    existing = await prisma.importRun.findUnique({
      where: {
        fileHash,
      },
    });

    if (existing && existing.status === "SUCCESS") {
      return {
        duplicate: true,
        importRunId: existing.id,
      };
    }

    throw new Error(
      "Another process has claimed this file"
    );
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
    if (error.code === "P2002") {
      existing = await prisma.importRun.findUnique({
        where: {
          fileHash,
        },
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

/**
 * Check that the feed is not suspiciously small compared with
 * the currently stored global inventory.
 */
const validateFeedCompleteness = (
  incomingVehicleCount,
  existingVehicleCount
) => {
  if (incomingVehicleCount < 1) {
    throw new Error(
      "Inventory synchronization rejected because the feed contains no valid unique VINs."
    );
  }

  if (existingVehicleCount < 1) {
    return;
  }

  const minimumAllowedCount = Math.ceil(
    existingVehicleCount * MIN_FEED_RATIO
  );

  if (incomingVehicleCount < minimumAllowedCount) {
    throw new Error(
      `Inventory synchronization rejected by the completeness safeguard. The database currently contains ${existingVehicleCount} vehicles across all dealers, but the feed contains only ${incomingVehicleCount} unique VINs. The configured minimum is ${minimumAllowedCount} (${MIN_FEED_RATIO * 100}% of current inventory). No inventory was changed.`
    );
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

    if (!/\.(?:csv|txt)$/i.test(fileName)) {
      throw new Error(
        `Unsupported inventory file type: ${fileName}. Only .csv and .txt are accepted.`
      );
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

    const fileHash = calculateFileHash(filePath);

    console.log(`File: ${fileName}`);
    console.log(`SHA-256: ${fileHash}`);

    const claim = await claimImport(fileName, fileHash);

    importRunId = claim.importRunId;
    alreadyImported = claim.duplicate;
    ownsImportRun = !claim.duplicate;

    if (claim.duplicate) {
      console.log(
        "Duplicate file detected. Import skipped."
      );

      const processedPath = moveFile(
        filePath,
        PROCESSED_DIR
      );

      return {
        success: true,
        duplicate: true,
        fileName,
        fileHash,
        processedPath,
      };
    }

    const feed = readInventoryFile(filePath);
    const rows = feed.records;

    if (rows.length === 0) {
      throw new Error(
        "Inventory file contains no data rows"
      );
    }

    console.log(
      `Inventory data rows found: ${rows.length}`
    );

    const { mappedRows, dealerMap } =
      mapAndValidateRows(feed);

    const rowsWithPhotos = mappedRows.filter(
      (item) =>
        Array.isArray(item.vehicle.photos) &&
        item.vehicle.photos.length > 0
    ).length;

    console.log(
      `Vehicles with image URLs: ${rowsWithPhotos}/${mappedRows.length}`
    );

    const uniqueVins = [
      ...new Set(
        mappedRows.map((item) => item.vehicle.vin)
      ),
    ];

    if (uniqueVins.length === 0) {
      throw new Error(
        "Inventory feed contains no unique VINs. No inventory was changed."
      );
    }

    // Check the entire inventory before any destructive transaction.
    const existingVehicleCount = await prisma.car.count();

    validateFeedCompleteness(
      uniqueVins.length,
      existingVehicleCount
    );

    // VIN is globally unique. Existing vehicles may be reassigned to the
    // dealer stated in this authoritative feed; that dealerId is updated
    // by getUpdateVehicleData during the transaction.
    const existingCars = await prisma.car.findMany({
      where: { vin: { in: uniqueVins } },
      select: { vin: true },
    });

    const existingVins = new Set(
      existingCars.map((car) => car.vin)
    );

    const seenVins = new Set();

    let insertedCount = 0;
    let updatedCount = 0;
    let deletedCount = 0;

    for (const item of mappedRows) {
      const vin = item.vehicle.vin;

      if (
        existingVins.has(vin) ||
        seenVins.has(vin)
      ) {
        updatedCount++;
      } else {
        insertedCount++;
      }

      seenVins.add(vin);
    }

    // All inventory updates, permanent deletions, and SUCCESS
    // logging are committed together in this transaction.
    await prisma.$transaction(
      async (tx) => {
        // Create/update every dealer represented in the feed before cars.
        for (const dealer of dealerMap.values()) {
          const updateData = buildDealerUpdateData(dealer);
          const { nameSource, ...dealerCreateData } = dealer;

          if (!dealerCreateData.name) {
            const existingDealer = await tx.dealer.findUnique({
              where: { id: dealer.id },
              select: { id: true },
            });
            if (!existingDealer) {
              throw new Error(
                `Dealer ${dealer.id} is not in the database and this feed has no dealer name. Provide a Dealer Name column or DEFAULT_DEALER_NAME.`
              );
            }
          }

          await tx.dealer.upsert({
            where: { id: dealer.id },
            update: updateData,
            create: dealerCreateData,
          });
        }

        // Upsert every vehicle present in the latest feed.
        // Existing VINs are updated; new VINs are inserted.
        // Duplicate VIN rows are processed sequentially, so the
        // last occurrence supplies the final values.
        for (const item of mappedRows) {
          await tx.car.upsert({
            where: {
              vin: item.vehicle.vin,
            },
            update: getUpdateVehicleData(
              item.vehicle
            ),
            create: getCreateVehicleData(
              item.vehicle
            ),
          });
        }

        // The CSV/TXT is the complete global inventory snapshot. Permanently
        // delete every database vehicle whose VIN is absent, regardless of
        // its previous dealerId. uniqueVins is guaranteed nonempty above.
        const deletionResult = await tx.car.deleteMany({
          where: {
            vin: { notIn: uniqueVins },
          },
        });

        deletedCount = deletionResult.count;

        // Mark the import successful in the same transaction.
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
              `${insertedCount} inserted, ` +
              `${updatedCount} updated, ` +
              `${deletedCount} permanently deleted.`,
          },
        });
      },
      {
        maxWait: 10000,
        timeout: 120000,
      }
    );

    databaseCommitted = true;

    console.log(
      "Database transaction committed successfully."
    );

    console.log(
      `Global inventory synchronized. Inserted: ${insertedCount}, Updated: ${updatedCount}, Permanently deleted: ${deletedCount}.`
    );

    // Archive only after the transaction has committed.
    const processedPath = moveFile(
      filePath,
      PROCESSED_DIR
    );

    return {
      success: true,
      duplicate: false,
      fileName,
      fileHash,
      rowsRead: rows.length,
      rowsSkipped: 0,
      insertedCount,
      updatedCount,
      deletedCount,
      dealersProcessed: dealerMap.size,
      dealerIds: [...dealerMap.keys()],
      processedPath,
    };
  } catch (error) {
    console.error(
      `Import failed for ${fileName}:`,
      error.message
    );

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
        const failedPath = moveFile(
          filePath,
          FAILED_DIR
        );

        console.error(
          `Failed file archived: ${failedPath}`
        );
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
    .filter((file) => /\.(?:csv|txt)$/i.test(file))
    .map((file) => ({
      file,
      filePath: path.join(INBOX_DIR, file),
      mtimeMs: fs.statSync(path.join(INBOX_DIR, file)).mtimeMs,
    }))
    .sort((a, b) => b.mtimeMs - a.mtimeMs || b.file.localeCompare(a.file));

  const summary = {
    discovered: files.length,
    imported: 0,
    duplicates: 0,
    superseded: 0,
    failed: 0,
    results: [],
  };

  if (files.length === 0) {
    console.log("No CSV/TXT inventory files found in inbox.");
    return summary;
  }

  // Try snapshots newest-first. The first successfully validated/imported
  // snapshot is authoritative. If the newest file is corrupt or incomplete,
  // processFile rejects it before the database transaction and the next
  // older file may be tried. Once one succeeds, older queued snapshots are
  // archived without import so they cannot roll inventory backwards.
  let successfulSnapshotFound = false;

  for (let index = 0; index < files.length; index++) {
    const entry = files[index];

    if (successfulSnapshotFound) {
      try {
        const archivedPath = moveFile(entry.filePath, PROCESSED_DIR);
        summary.superseded++;
        summary.results.push({
          success: true,
          superseded: true,
          fileName: entry.file,
          archivedPath,
          message: "Older pending snapshot archived without import; a newer snapshot was successfully applied.",
        });
      } catch (error) {
        summary.failed++;
        summary.results.push({
          success: false,
          fileName: entry.file,
          error: `Could not archive superseded snapshot: ${error.message}`,
        });
      }
      continue;
    }

    try {
      const result = await processFile(entry.filePath);
      if (result.duplicate) summary.duplicates++;
      else summary.imported++;
      summary.results.push(result);
      successfulSnapshotFound = true;
    } catch (error) {
      summary.failed++;
      summary.results.push({
        success: false,
        fileName: entry.file,
        error: error.message,
      });
    }
  }

  console.log(
    "========== INVENTORY IMPORT SUMMARY =========="
  );

  console.log(summary);

  return summary;
};

module.exports = {
  run,
  processFile,
};
