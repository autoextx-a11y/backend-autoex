
const fs = require("fs");
const path = require("path");
const { parse } = require("csv-parse/sync");

const filePath = path.resolve(
  process.cwd(),
  "feed",
  "inbox",
  "Capital One_2026-11-08_export.csv.csv"
);

try {
  if (!fs.existsSync(filePath)) {
    throw new Error("CSV file not found in feed/inbox.");
  }

  const content = new TextDecoder("windows-1252").decode(
    fs.readFileSync(filePath)
  );

  const records = parse(content, {
    columns: true,
    bom: true,
    skip_empty_lines: true,
    trim: true,
    to: 2,
  });

  if (records.length === 0) {
    throw new Error("CSV contains no data records.");
  }

  console.log("\nCSV inspection successful!");
  console.log("\nColumn names:");

  Object.keys(records[0]).forEach((column, index) => {
    console.log(`${index + 1}. ${column}`);
  });

  console.log("\nSample data rows found:", records.length);
  console.log("No database changes were made.");
} catch (error) {
  console.error("\nCSV INSPECTION FAILED:");
  console.error(error.message);
  process.exitCode = 1;
}
