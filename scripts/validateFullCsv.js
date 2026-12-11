
require("dotenv").config();

const fs = require("fs");
const path = require("path");
const { parse } = require("csv-parse/sync");

const { mapDealer, mapVehicle } =
  require("../src/services/vehicleMapper");

async function main() {
  const filePath = path.resolve(
    process.cwd(),
    "feed",
    "inbox",
    "Capital One_2026-11-08_export.csv.csv"
  );

  const content = new TextDecoder("windows-1252").decode(
    fs.readFileSync(filePath)
  );

  const records = parse(content, {
    columns: true,
    bom: true,
    skip_empty_lines: true,
    trim: true,
  });

  const vins = new Set();
  const dealerIds = new Set();

  let validVehicles = 0;
  let invalidVehicles = 0;
  let duplicateVins = 0;
  let invalidDealers = 0;

  const invalidRows = [];

  records.forEach((row, index) => {
    const dealer = mapDealer(row);
    const vehicle = mapVehicle(row);

    if (!dealer) {
      invalidDealers++;
    } else {
      dealerIds.add(dealer.id);
    }

    if (!vehicle) {
      invalidVehicles++;
      invalidRows.push(index + 1);
      return;
    }

    if (vins.has(vehicle.vin)) {
      duplicateVins++;
      invalidRows.push(index + 1);
      return;
    }

    vins.add(vehicle.vin);
    validVehicles++;
  });

  console.log("\n========== FULL CSV VALIDATION ==========");
  console.log("Total CSV rows:", records.length);
  console.log("Valid vehicles:", validVehicles);
  console.log("Invalid vehicles:", invalidVehicles);
  console.log("Duplicate VINs:", duplicateVins);
  console.log("Invalid dealer rows:", invalidDealers);
  console.log("Unique dealer IDs:", [...dealerIds]);

  if (invalidRows.length) {
    console.log("Rows requiring attention:", invalidRows);
  }

  const passed =
    validVehicles === records.length &&
    invalidVehicles === 0 &&
    duplicateVins === 0 &&
    invalidDealers === 0 &&
    dealerIds.size === 1;

  console.log(
    "\nOverall result:",
    passed ? "VALIDATION PASSED" : "VALIDATION NEEDS REVIEW"
  );

  console.log("No database changes were made.");
}

main().catch((error) => {
  console.error("VALIDATION FAILED:", error.message);
  process.exitCode = 1;
});
