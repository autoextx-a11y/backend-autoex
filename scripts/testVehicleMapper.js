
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

  console.log("Total CSV records:", records.length);

  const row = records[0];

  const dealer = mapDealer(row);
  const vehicle = mapVehicle(row);

  console.log("\nDEALER MAPPING:");
  console.log("Valid dealer:", Boolean(dealer));
  console.log("Dealer ID:", dealer?.id);
  console.log("Dealer name:", dealer?.name);

  console.log("\nVEHICLE MAPPING:");
  console.log("Valid vehicle:", Boolean(vehicle));
  console.log("Mapped fields:", vehicle ? Object.keys(vehicle) : []);
  console.log("Year:", vehicle?.year);
  console.log("Make:", vehicle?.make);
  console.log("Model:", vehicle?.model);
  console.log("VIN valid:", /^[A-HJ-NPR-Z0-9]{17}$/i.test(vehicle?.vin || ""));
  console.log("Price:", vehicle?.price);
  console.log("Photo count:", vehicle?.photos?.length);
  console.log("Equipment count:", vehicle?.equipment?.length);
  console.log("Photo update date:", vehicle?.photosUpdatedAt);

  console.log("\nNo database changes were made.");
}

main().catch((error) => {
  console.error("MAPPER TEST FAILED:", error);
  process.exitCode = 1;
});
