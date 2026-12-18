
// const parseNumber = (value) => {
//   if (value === null || value === undefined || String(value).trim() === "") {
//     return null;
//   }

//   const cleaned = String(value).replace(/[$,\s]/g, "");
//   const number = Number(cleaned);

//   return Number.isFinite(number) ? Math.round(number) : null;
// };

// const parseBoolean = (value) => {
//   const normalized = String(value ?? "").trim().toLowerCase();

//   return ["yes", "true", "1", "y"].includes(normalized);
// };

// const splitList = (value) => {
//   if (!value) return [];

//   return String(value)
//     .split(",")
//     .map((item) => item.trim())
//     .filter(Boolean);
// };

// const parsePhotoDate = (value) => {
//   if (!value) return null;

//   // Capital One format: MM/DD/YYYY HH:mm
//   const match = String(value).trim().match(
//     /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?$/
//   );

//   if (!match) return null;

//   const [, month, day, year, hour = "0", minute = "0"] = match;

//   const date = new Date(
//     Number(year),
//     Number(month) - 1,
//     Number(day),
//     Number(hour),
//     Number(minute)
//   );

//   if (Number.isNaN(date.getTime())) return null;

//   return date;
// };

// const mapDealer = (row) => ({
//   id: parseNumber(row["DealerID"]),
//   name: String(row["Dealer Name"] || "").trim(),
//   address: String(row["Address"] || "").trim() || null,
//   city: String(row["City"] || "").trim() || null,
//   state: String(row["state"] || "").trim() || null,
//   zip: String(row["Zip"] || "").trim() || null,
//   phone: String(row["Phone"] || "").trim() || null,
// });

// const mapVehicle = (row, dealerId) => {
//   const vin = String(row["VIN"] || "").trim().toUpperCase();

//   const year = parseNumber(row["Year"]);
//   const make = String(row["make"] || row["Make"] || "").trim();
//   const model = String(row["Model"] || "").trim();

//   if (!vin || !year || !make || !model) {
//     throw new Error(`Missing required vehicle information. VIN: ${vin || "Missing"}`);
//   }

//   if (vin.length !== 17) {
//     throw new Error(`Invalid VIN length for ${vin}`);
//   }

//   return {
//     vin,
//     dealerId,

//     stockNumber: String(row["Stock Number"] || "").trim() || null,

//     year,
//     make,
//     model,
//     trim: String(row["Trim"] || "").trim() || null,

//     odometer: parseNumber(row["Odometer"]),
//     price: parseNumber(row["Price"]),

//     exteriorColor: String(row["Exterior Color"] || "").trim() || null,
//     interiorColor: String(row["Interior Color"] || "").trim() || null,
//     transmission: String(row["Transmission"] || "").trim() || null,

//     bodyStyle: String(row["Style"] || "").trim() || null,
//     condition: String(row["Condition"] || "").trim() || null,
//     certified: parseBoolean(row["Certified Pre-Owned"]),

//     // These fields are not supplied as separate columns
//     // in the current Capital One CSV.
//     engine: null,
//     driveTrain: null,
//     fuelType: null,
//     carfaxUrl: null,

//     description: String(row["WebAdDescription"] || "").trim() || null,

//     // Empty photos are valid. Do not reject the vehicle.
//     photos: splitList(row["PhotoURLs"]),

//     equipment: splitList(row["EquipmentCode"]),

//     photosUpdatedAt: parsePhotoDate(row["LatestPhotoModifiedDate"]),

//     vdpUrl: String(row["VdpURL"] || "").trim() || null,

//     isActive: true,
//     lastSeenAt: new Date(),
//   };
// };

// module.exports = {
//   mapDealer,
//   mapVehicle,
// };
//--------------
// const CURRENT_YEAR = new Date().getFullYear();

// const cleanText = (value) => {
//   if (value === null || value === undefined) return null;
//   const text = String(value).replace(/\u0000/g, "").trim();
//   if (!text || /^(?:n\/?a|not available|unknown|null|undefined|none|-)$/i.test(text)) {
//     return null;
//   }
//   return text;
// };

// const normalizeHeader = (value) =>
//   String(value ?? "")
//     .normalize("NFKD")
//     .replace(/[\u0300-\u036f]/g, "")
//     .toLowerCase()
//     .replace(/&/g, " and ")
//     .replace(/[^a-z0-9]/g, "");

// const FIELD_ALIASES = {
//   dealerId: [
//     "dealerid", "dealer id", "dealer id number", "dealer identifier", "dealer number",
//     "dealer no", "dealer code", "dealercode", "store id", "store number",
//     "location id", "account id", "seller id", "seller number",
//   ],
//   dealerName: [
//     "dealer name", "dealername", "dealership", "dealership name", "store name",
//     "business name", "seller name", "company name", "vendor name", "location name",
//   ],
//   vin: [
//     "vin", "vin number", "vin no", "vin#", "vehicle vin", "vehiclevin",
//     "vehicle identification number", "vehicle identification no", "vehicle id number",
//     "vehicle identification", "vehicle identification number vin", "chassis number",
//   ],
//   stockNumber: [
//     "stock", "stoke", "stoke number", "stock number", "stock no", "stockno",
//     "stock#", "stock id", "stocknumber", "stocknum", "stk", "stk no", "stk#",
//     "unit number", "unit no", "unit#", "inventory number", "inventory no",
//     "inventory id", "vehicle stock number", "vehicle stock id", "reference number",
//   ],
//   year: ["year", "model year", "modelyear", "vehicle year", "yr", "model yr"],
//   make: ["make", "vehicle make", "manufacturer", "vehicle manufacturer", "marque", "brand"],
//   model: ["model", "vehicle model", "vehicle model name", "model name"],
//   trim: ["trim", "trim level", "series", "submodel", "vehicle trim"],
//   bodyStyle: ["style", "body", "body style", "bodystyle", "body type", "vehicle type", "vehicle body"],
//   odometer: ["odometer", "mileage", "miles", "odometer reading", "vehicle miles", "distance", "mileage miles", "odometer miles"],
//   price: [
//     "price", "sale price", "selling price", "internet price", "online price",
//     "asking price", "retail price", "list price", "advertised price", "vehicle price",
//   ],
//   exteriorColor: ["exterior", "exterior color", "ext color", "outside color", "paint color"],
//   interiorColor: ["interior", "interior color", "int color", "inside color"],
//   transmission: ["transmission", "trans", "gearbox"],
//   condition: ["condition", "vehicle condition", "title condition"],
//   certified: ["certified", "certified pre owned", "certified pre-owned", "cpo"],
//   engine: ["engine", "engine description", "motor"],
//   driveTrain: ["drivetrain", "drive train", "drive type", "drive"],
//   fuelType: ["fuel", "fuel type", "fueltype", "energy type"],
//   carfaxUrl: ["carfax", "carfax url", "vehicle history url", "history report url"],
//   description: [
//     "description", "vehicle description", "web ad description", "webaddescription",
//     "comments", "advertisement", "ad description", "marketing description",
//   ],
//   photos: [
//     "photo", "photos", "photo url", "photo urls", "photourls", "image", "images",
//     "image url", "image urls", "picture", "pictures", "picture urls", "image links",
//     "photo links", "listing photos", "vehicle photos", "vehicle images", "primary image",
//   ],
//   equipment: ["equipment", "equipment code", "equipmentcode", "features", "options", "installed options"],
//   photosUpdatedAt: [
//     "latest photo modified date", "latestphotomodifieddate", "photo updated at",
//     "photos updated at", "image updated at",
//   ],
//   vdpUrl: ["vdp", "vdp url", "vehicle detail page", "vehicle detail url", "listing url", "detail url"],
//   address: ["address", "street address", "dealer address"],
//   city: ["city", "dealer city"],
//   state: ["state", "province", "region", "dealer state"],
//   zip: ["zip", "zipcode", "zip code", "postal code", "postcode"],
//   phone: ["phone", "telephone", "dealer phone", "business phone"],
// };

// const ALIAS_TO_FIELD = new Map();
// for (const [field, aliases] of Object.entries(FIELD_ALIASES)) {
//   ALIAS_TO_FIELD.set(normalizeHeader(field), field);
//   for (const alias of aliases) ALIAS_TO_FIELD.set(normalizeHeader(alias), field);
// }

// const KNOWN_MAKES = new Set(
//   [
//     "Acura", "Alfa Romeo", "Aston Martin", "Audi", "Bentley", "BMW", "Buick",
//     "BYD", "Cadillac", "Chevrolet", "Chrysler", "Dodge", "Fiat", "Ford",
//     "Genesis", "GMC", "Honda", "Hyundai", "Infiniti", "Isuzu", "Jaguar",
//     "Jeep", "Kia", "Lamborghini", "Land Rover", "Lexus", "Lincoln", "Lotus",
//     "Lucid", "Maserati", "Mazda", "McLaren", "Mercedes-Benz", "Mercedes Benz",
//     "Mercury", "Mini", "Mitsubishi", "Nissan", "Oldsmobile", "Peugeot", "Plymouth",
//     "Polestar", "Pontiac", "Porsche", "Ram", "Rivian", "Rolls-Royce", "Saab",
//     "Saturn", "Scion", "Smart", "Subaru", "Suzuki", "Tesla", "Toyota",
//     "Volkswagen", "Volvo", "Hummer", "Karma", "Fisker", "Freightliner",
//     "International", "Kenworth", "Peterbilt", "Western Star", "Workhorse",
//   ].map(normalizeHeader)
// );

// const isValidVin = (value) => /^[A-HJ-NPR-Z0-9]{17}$/i.test(String(value ?? "").trim());

// const parseNumber = (value) => {
//   const text = cleanText(value);
//   if (text === null) return null;
//   const negative = /^\(.*\)$/.test(text);
//   const cleaned = text.replace(/[,$\s()]/g, "").replace(/[^0-9.+-]/g, "");
//   if (!cleaned || !/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(cleaned)) return null;
//   const number = Number(cleaned) * (negative ? -1 : 1);
//   return Number.isFinite(number) ? Math.round(number) : null;
// };

// const parseBoolean = (value) => {
//   const text = cleanText(value);
//   if (text === null) return null;
//   const normalized = text.toLowerCase();
//   if (["yes", "true", "1", "y", "certified", "cpo"].includes(normalized)) return true;
//   if (["no", "false", "0", "n", "not certified", "non-certified"].includes(normalized)) return false;
//   return null;
// };

// const splitList = (value) => {
//   const text = cleanText(value);
//   if (text === null) return [];
//   const values = text
//     .split(/[,;|\r\n]+/)
//     .map((item) => item.trim())
//     .filter(Boolean);
//   return [...new Set(values)];
// };

// const parsePhotoDate = (value) => {
//   const text = cleanText(value);
//   if (!text) return null;

//   const date = new Date(text);
//   if (!Number.isNaN(date.getTime())) return date;

//   const match = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?$/);
//   if (!match) return null;
//   const [, month, day, year, hour = "0", minute = "0"] = match;
//   const parsed = new Date(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute));
//   return Number.isNaN(parsed.getTime()) ? null : parsed;
// };

// const isImageUrl = (value) => {
//   const text = String(value ?? "");
//   const urls = text.match(/https?:\/\/[^\s,;|<>"']+/gi) || [];
//   return urls.some((candidate) => {
//     try {
//       const parsed = new URL(candidate.replace(/[),.]+$/, ""));
//       return /\.(?:jpe?g|png|webp|gif|bmp|avif|heic|tiff?)(?:$|\?)/i.test(parsed.pathname + parsed.search) ||
//         /(?:image|images|photo|photos|picture|pictures)/i.test(parsed.hostname + parsed.pathname);
//     } catch {
//       return false;
//     }
//   });
// };

// const extractInventoryUrl = (description) => {
//   const text = String(description ?? "");
//   const urls = text.match(/https?:\/\/[^\s'"<>]+/gi) || [];
//   return urls.map((url) => url.replace(/[),.]+$/, "")).find((url) => /\/inventory\//i.test(url)) || null;
// };

// const getCell = (row, field) => cleanText(row?.[field]);

// const mapDealer = (row, inferredName = null) => {
//   const feedName = getCell(row, "dealerName");
//   const configuredName = cleanText(process.env.DEFAULT_DEALER_NAME);
//   const descriptionName = cleanText(inferredName);
//   const name = feedName || configuredName || descriptionName || null;

//   return {
//     id: parseNumber(row?.dealerId ?? row?.DealerID ?? row?.["Dealer ID"] ?? process.env.DEFAULT_DEALER_ID),
//     name,
//     // Track the source so an inferred marketing name does not overwrite a
//     // verified dealer name already stored in PostgreSQL.
//     nameSource: feedName ? "feed" : configuredName ? "environment" : descriptionName ? "description" : null,
//     address: getCell(row, "address"),
//     city: getCell(row, "city"),
//     state: getCell(row, "state"),
//     zip: getCell(row, "zip"),
//     phone: getCell(row, "phone"),
//   };
// };

// const mapVehicle = (row, dealerId) => {
//   const vin = String(row?.vin ?? "").trim().toUpperCase().replace(/[\s-]+/g, "");
//   const year = parseNumber(row?.year);
//   const make = getCell(row, "make");
//   const model = getCell(row, "model");
//   const description = getCell(row, "description");
//   const photoValues = splitList(row?.photos);
//   const photos = photoValues.filter((value) => {
//     try {
//       const url = new URL(value);
//       return ["http:", "https:"].includes(url.protocol);
//     } catch {
//       return false;
//     }
//   });

//   return {
//     vin,
//     dealerId,
//     stockNumber: getCell(row, "stockNumber"),
//     year,
//     make,
//     model,
//     trim: getCell(row, "trim"),
//     odometer: parseNumber(row?.odometer),
//     price: parseNumber(row?.price),
//     exteriorColor: getCell(row, "exteriorColor"),
//     interiorColor: getCell(row, "interiorColor"),
//     transmission: getCell(row, "transmission"),
//     bodyStyle: getCell(row, "bodyStyle"),
//     condition: getCell(row, "condition"),
//     certified: parseBoolean(row?.certified),
//     engine: getCell(row, "engine"),
//     driveTrain: getCell(row, "driveTrain"),
//     fuelType: getCell(row, "fuelType"),
//     carfaxUrl: getCell(row, "carfaxUrl"),
//     description,
//     photos,
//     equipment: splitList(row?.equipment),
//     photosUpdatedAt: parsePhotoDate(row?.photosUpdatedAt),
//     vdpUrl: getCell(row, "vdpUrl") || extractInventoryUrl(description),
//     isActive: true,
//     lastSeenAt: new Date(),
//   };
// };

// const isPlausibleYear = (value) => {
//   const number = Number(String(value ?? "").trim());
//   return Number.isInteger(number) && number >= 1886 && number <= CURRENT_YEAR + 2;
// };

// const nonEmptyRatio = (values, predicate) => {
//   if (!values.length) return 0;
//   return values.filter((value) => cleanText(value) !== null && predicate(value)).length / values.length;
// };

// const isHeaderRow = (row) => {
//   if (!Array.isArray(row) || !row.length) return false;
//   const recognized = row.filter((cell) => ALIAS_TO_FIELD.has(normalizeHeader(cell))).length;
//   const containsDataVin = row.some(isValidVin);
//   const containsYearValue = row.some(isPlausibleYear);
//   return recognized >= 2 && !containsDataVin && !containsYearValue;
// };

// const mapHeaderRow = (headers, values) => {
//   const record = {};
//   const photoValues = [];
//   const equipmentValues = [];

//   headers.forEach((header, index) => {
//     const normalizedHeader = normalizeHeader(header);
//     let field = ALIAS_TO_FIELD.get(normalizedHeader);

//     // Suppliers sometimes split image URLs or options across numbered columns
//     // (Photo1, Image_02, Equipment 1, Option2, and similar names).
//     if (!field && /^(?:photo|photos|image|images|picture|pictures)(?:url|link)?\d+$/.test(normalizedHeader)) {
//       field = "photos";
//     }
//     if (!field && /^(?:equipment|feature|option)(?:code)?\d+$/.test(normalizedHeader)) {
//       field = "equipment";
//     }
//     if (!field) return;

//     const value = values[index] ?? "";
//     if (field === "photos") {
//       if (cleanText(value)) photoValues.push(String(value));
//       return;
//     }
//     if (field === "equipment") {
//       if (cleanText(value)) equipmentValues.push(String(value));
//       return;
//     }

//     if (record[field] === undefined || !cleanText(record[field])) record[field] = value;
//   });

//   if (photoValues.length) record.photos = photoValues.join(",");
//   if (equipmentValues.length) record.equipment = equipmentValues.join(",");
//   return record;
// };

// const makeDealerCenterProfile = (matrix) => {
//   const sample = matrix.filter((row) => Array.isArray(row) && row.length > 0).slice(0, 25);
//   // This known DealerCenter export has 20 required-position columns plus up to
//   // four optional trailing columns. Some exports omit blank trailing cells.
//   if (!sample.length || sample.some((row) => row.length < 20 || row.length > 24)) return null;

//   const ratioAt = (index, predicate) => nonEmptyRatio(sample.map((row) => row[index]), predicate);
//   const numericDealerIdRatio = ratioAt(0, (value) => /^\d{3,15}$/.test(String(value).trim()));
//   const vinRatio = ratioAt(2, isValidVin);
//   const yearRatio = ratioAt(6, isPlausibleYear);
//   const makeRatio = ratioAt(4, (value) => String(value).trim().length >= 2);
//   const modelRatio = ratioAt(5, (value) => String(value).trim().length >= 1);
//   const imageRatio = ratioAt(19, isImageUrl);

//   if (
//     numericDealerIdRatio < 0.8 || vinRatio < 0.8 || yearRatio < 0.8 ||
//     makeRatio < 0.8 || modelRatio < 0.8
//   ) return null;

//   return {
//     id: "dealercenter-24-column-headerless",
//     indexes: {
//       dealerId: 0,
//       vin: 2,
//       stockNumber: 3,
//       make: 4,
//       model: 5,
//       year: 6,
//       trim: 7,
//       bodyStyle: 8,
//       odometer: 9,
//       engine: 10,
//       fuelType: 12,
//       transmission: 13,
//       price: 14,
//       exteriorColor: 15,
//       interiorColor: 16,
//       equipment: 17,
//       description: 18,
//       photos: 19,
//     },
//   };
// };

// const inferDealerNameFromDescriptions = (records) => {
//   const names = records
//     .map((row) => String(row.description ?? "").match(/\bWelcome to\s+([^—–!<\r\n]+?)(?:\s+[—–-]|!|<br|,\s*your trusted|$)/i)?.[1]?.trim())
//     .filter(Boolean);
//   if (!names.length) return null;
//   const counts = new Map();
//   for (const name of names) counts.set(name, (counts.get(name) || 0) + 1);
//   const [bestName, count] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
//   return count / names.length >= 0.8 ? bestName : null;
// };

// const mapProfileRows = (matrix, profile) =>
//   matrix.map((values) => {
//     const record = {};
//     for (const [field, index] of Object.entries(profile.indexes)) record[field] = values[index] ?? "";
//     return record;
//   });

// const inferColumnIndex = (matrix, predicate, minimumRatio = 0.8) => {
//   const width = Math.max(0, ...matrix.map((row) => row.length));
//   let best = null;
//   for (let index = 0; index < width; index++) {
//     const values = matrix.map((row) => row[index] ?? "");
//     const ratio = nonEmptyRatio(values, predicate);
//     if (ratio >= minimumRatio && (!best || ratio > best.ratio)) best = { index, ratio };
//   }
//   return best?.index ?? null;
// };

// const genericHeaderlessRows = (matrix) => {
//   const records = matrix.map(() => ({}));
//   const width = Math.max(0, ...matrix.map((row) => row.length));
//   const assignColumn = (field, index) => {
//     if (index === null || index < 0 || index >= width) return;
//     matrix.forEach((values, rowIndex) => { records[rowIndex][field] = values[index] ?? ""; });
//   };

//   const vinIndex = inferColumnIndex(matrix, isValidVin, 0.8);
//   const yearIndex = inferColumnIndex(matrix, isPlausibleYear, 0.8);
//   const isImageCell = isImageUrl;
//   const photoIndexes = [];
//   for (let index = 0; index < width; index++) {
//     const values = matrix.map((row) => row[index] ?? "");
//     if (nonEmptyRatio(values, isImageCell) >= 0.25) photoIndexes.push(index);
//   }
//   const descriptionIndex = inferColumnIndex(matrix, (value) => String(value).length > 120 && /[a-z]{4}/i.test(String(value)), 0.6);

//   assignColumn("vin", vinIndex);
//   assignColumn("year", yearIndex);
//   if (photoIndexes.length) {
//     matrix.forEach((values, rowIndex) => {
//       records[rowIndex].photos = photoIndexes
//         .map((index) => values[index] ?? "")
//         .filter((value) => cleanText(value))
//         .join(",");
//     });
//   }
//   assignColumn("description", descriptionIndex);

//   // A high-confidence make column is identified against a broad automotive make list.
//   let makeIndex = null;
//   for (let index = 0; index < width; index++) {
//     const values = matrix.map((row) => row[index] ?? "");
//     const ratio = nonEmptyRatio(values, (value) => KNOWN_MAKES.has(normalizeHeader(value)));
//     if (ratio >= 0.6) {
//       makeIndex = index;
//       break;
//     }
//   }
//   if (makeIndex !== null) {
//     assignColumn("make", makeIndex);
//     const nextIndex = makeIndex + 1;
//     if (nextIndex < width && nextIndex !== yearIndex) assignColumn("model", nextIndex);
//   }

//   // Headerless stock identifiers often contain both letters and digits. Search
//   // all otherwise-unmapped columns, then prefer the one closest to the VIN.
//   // This is intentionally conservative: numeric-only columns can be dealer IDs,
//   // prices, mileage, or stock numbers and are not guessed without a profile.
//   const modelIndex = makeIndex !== null && makeIndex + 1 < width ? makeIndex + 1 : null;
//   const used = new Set([
//     vinIndex,
//     yearIndex,
//     ...photoIndexes,
//     descriptionIndex,
//     makeIndex,
//     modelIndex,
//   ].filter((value) => value !== null));

//   const stockCandidates = [];
//   for (let index = 0; index < width; index++) {
//     if (used.has(index)) continue;
//     const values = matrix.map((row) => String(row[index] ?? "").trim());
//     const nonBlank = values.filter(Boolean);
//     const uniqueRatio = nonBlank.length ? new Set(nonBlank).size / nonBlank.length : 0;
//     const stockLike = (value) => {
//       const text = String(value ?? "").trim();
//       return /^[A-Z0-9-]{3,18}$/i.test(text) &&
//         /[A-Z]/i.test(text) && /\d/.test(text) &&
//         !isValidVin(text) && !isPlausibleYear(text) &&
//         !KNOWN_MAKES.has(normalizeHeader(text));
//     };
//     const ratio = nonEmptyRatio(values, stockLike);
//     if (ratio >= 0.8 && uniqueRatio >= 0.7) {
//       stockCandidates.push({ index, ratio, distance: vinIndex === null ? Infinity : Math.abs(index - vinIndex) });
//     }
//   }

//   stockCandidates.sort((a, b) => a.distance - b.distance || b.ratio - a.ratio);
//   if (stockCandidates.length && (
//     stockCandidates.length === 1 ||
//     stockCandidates[0].distance < stockCandidates[1].distance ||
//     stockCandidates[0].ratio > stockCandidates[1].ratio + 0.05
//   )) {
//     assignColumn("stockNumber", stockCandidates[0].index);
//   }


//   // A dealer ID usually repeats across many vehicles, unlike a unique stock
//   // number. Infer only a clearly repeated numeric identifier; otherwise require
//   // a header or DEFAULT_DEALER_ID instead of guessing.
//   const dealerCandidates = [];
//   for (let index = 0; index < width; index++) {
//     if (used.has(index)) continue;
//     const values = matrix.map((row) => String(row[index] ?? "").trim()).filter(Boolean);
//     if (!values.length || values.some((value) => !/^\d{3,15}$/.test(value))) continue;
//     const unique = new Set(values);
//     const uniqueRatio = unique.size / values.length;
//     if (unique.size <= Math.max(3, Math.ceil(values.length * 0.08)) && uniqueRatio <= 0.2) {
//       dealerCandidates.push({ index, uniqueCount: unique.size, uniqueRatio });
//     }
//   }
//   dealerCandidates.sort((a, b) => a.uniqueRatio - b.uniqueRatio || a.uniqueCount - b.uniqueCount);
//   const dealerIndex = dealerCandidates.length === 1 ||
//     (dealerCandidates.length > 1 && dealerCandidates[0].uniqueRatio + 0.01 < dealerCandidates[1].uniqueRatio)
//     ? dealerCandidates[0].index
//     : null;
//   assignColumn("dealerId", dealerIndex);

//   // High-confidence categorical fields can be inferred without headings.
//   const inferCategorical = (field, allowedValues, minRatio = 0.65) => {
//     const allowed = new Set(allowedValues.map(normalizeHeader));
//     const index = inferColumnIndex(matrix, (value) => allowed.has(normalizeHeader(value)), minRatio);
//     if (index !== null && !used.has(index)) {
//       assignColumn(field, index);
//       used.add(index);
//     }
//   };

//   inferCategorical("bodyStyle", ["sedan", "suv", "sport utility", "coupe", "convertible", "pickup", "truck", "van", "minivan", "wagon", "hatchback", "crossover", "roadster"]);
//   inferCategorical("transmission", ["automatic", "manual", "cvt", "automatic cvt", "dual clutch", "single speed", "unknown"]);
//   inferCategorical("fuelType", ["gasoline", "gas", "diesel", "electric", "hybrid", "plug-in hybrid", "flex fuel", "e85", "hydrogen"]);
//   inferCategorical("condition", ["new", "used", "certified pre-owned", "certified", "cpo"]);
//   inferCategorical("exteriorColor", ["black", "white", "silver", "gray", "grey", "red", "blue", "green", "brown", "beige", "gold", "orange", "yellow", "purple", "burgundy", "maroon"]);
//   inferCategorical("interiorColor", ["black", "white", "silver", "gray", "grey", "red", "blue", "green", "brown", "beige", "tan", "cream", "charcoal"]);

//   // Engine descriptions are distinctive text values (e.g. V6 3.5 Liter or
//   // Dual Electric Motors), unlike free-form descriptions or option lists.
//   const engineIndex = inferColumnIndex(matrix, (value) =>
//     /\b(?:v[0-9]|i[0-9]|inline\s*[0-9]|flat\s*[0-9]|\d(?:\.\d)?\s*(?:liter|l)\b|electric\s+motor)\b/i.test(String(value)), 0.6);
//   if (engineIndex !== null && !used.has(engineIndex)) {
//     assignColumn("engine", engineIndex);
//     used.add(engineIndex);
//   }

//   // A VDP URL can be identified by common vehicle-detail path patterns.
//   const vdpIndex = inferColumnIndex(matrix, (value) => {
//     const text = String(value ?? "");
//     return /https?:\/\//i.test(text) && /\/(?:inventory|vehicle|vehicles|details?)\//i.test(text) && !isImageUrl(text);
//   }, 0.5);
//   if (vdpIndex !== null && !used.has(vdpIndex)) assignColumn("vdpUrl", vdpIndex);

//   return records;
// };

// const normalizeFeedMatrix = (matrix) => {
//   if (!Array.isArray(matrix) || matrix.length === 0) {
//     throw new Error("The inventory file contains no data rows.");
//   }

//   if (isHeaderRow(matrix[0])) {
//     const headers = matrix[0];
//     const valuesRows = matrix.slice(1).filter((row) => row.some((cell) => String(cell ?? "").trim() !== ""));
//     const records = valuesRows.map((values) => mapHeaderRow(headers, values));

//     // Even in a headered file, fill only high-confidence missing fields from values.
//     const inferred = genericHeaderlessRows(valuesRows);
//     for (let rowIndex = 0; rowIndex < records.length; rowIndex++) {
//       for (const [field, value] of Object.entries(inferred[rowIndex] || {})) {
//         if (records[rowIndex][field] === undefined || !cleanText(records[rowIndex][field])) {
//           if (cleanText(value)) records[rowIndex][field] = value;
//         }
//       }
//     }

//     return { records, headerDetected: true, profile: "header-alias-mapping" };
//   }

//   const profile = makeDealerCenterProfile(matrix);
//   if (profile) {
//     return {
//       records: mapProfileRows(matrix, profile),
//       headerDetected: false,
//       profile: profile.id,
//     };
//   }

//   const records = genericHeaderlessRows(matrix);
//   const requiredCoverage = records.filter((row) =>
//     isValidVin(row.vin) && isPlausibleYear(row.year) && cleanText(row.make) && cleanText(row.model)
//   ).length / records.length;

//   if (requiredCoverage < 0.8) {
//     throw new Error(
//       "This file has no recognizable header and does not match a supported headerless layout. " +
//       "VIN/year/photos can be inferred when their values are unambiguous, but make/model/dealer fields " +
//       "cannot be safely guessed. Provide a header row or configure a source-specific column profile."
//     );
//   }

//   return { records, headerDetected: false, profile: "value-inferred-headerless" };
// };

// module.exports = {
//   FIELD_ALIASES,
//   normalizeHeader,
//   normalizeFeedMatrix,
//   inferDealerNameFromDescriptions,
//   mapDealer,
//   mapVehicle,
//   isValidVin,
//   isPlausibleYear,
// };
const CURRENT_YEAR = new Date().getFullYear();

const cleanText = (value) => {
  if (value === null || value === undefined) return null;
  const text = String(value).replace(/\u0000/g, "").trim();
  if (!text || /^(?:n\/?a|not available|unknown|null|undefined|none|-)$/i.test(text)) {
    return null;
  }
  return text;
};

const normalizeHeader = (value) =>
  String(value ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]/g, "");

const FIELD_ALIASES = {
  dealerId: [
    "dealerid", "dealer id", "dealer id number", "dealer identifier", "dealer number",
    "dealer no", "dealer code", "dealercode", "store id", "store number",
    "location id", "dcid", "dealercenterid", "dealer center id", "seller id", "seller number",
  ],
  dealerName: [
    "dealer name", "dealername", "dealership", "dealership name", "store name",
    "business name", "seller name", "company name", "vendor name", "location name",
  ],
  vin: [
    "vin", "vin number", "vin no", "vin#", "vehicle vin", "vehiclevin",
    "vehicle identification number", "vehicle identification no", "vehicle id number",
    "vehicle identification", "vehicle identification number vin", "chassis number",
  ],
  stockNumber: [
    "stock", "stoke", "stoke number", "stock number", "stock no", "stockno",
    "stock#", "stock id", "stocknumber", "stocknum", "stk", "stk no", "stk#",
    "unit number", "unit no", "unit#", "inventory number", "inventory no",
    "inventory id", "vehicle stock number", "vehicle stock id", "reference number",
  ],
  year: ["year", "model year", "modelyear", "vehicle year", "yr", "model yr"],
  make: ["make", "vehicle make", "manufacturer", "vehicle manufacturer", "marque", "brand"],
  model: ["model", "vehicle model", "vehicle model name", "model name"],
  trim: ["trim", "trim level", "series", "submodel", "vehicle trim"],
  bodyStyle: ["style", "body", "body style", "bodystyle", "body type", "vehicle type", "vehicle body"],
  odometer: ["odometer", "mileage", "miles", "odometer reading", "vehicle miles", "distance", "mileage miles", "odometer miles"],
  price: [
    "price", "sale price", "selling price", "internet price", "online price",
    "asking price", "retail price", "list price", "advertised price", "vehicle price",
    "special price", "specialprice",
  ],
  exteriorColor: ["exterior", "exterior color", "ext color", "outside color", "paint color"],
  interiorColor: ["interior", "interior color", "int color", "inside color"],
  transmission: ["transmission", "trans", "gearbox"],
  condition: ["condition", "vehicle condition", "title condition"],
  certified: ["certified", "certified pre owned", "certified pre-owned", "cpo"],
  engine: ["engine", "engine description", "motor"],
  driveTrain: ["drivetrain", "drive train", "drive type", "drive"],
  fuelType: ["fuel", "fuel type", "fueltype", "energy type"],
  carfaxUrl: ["carfax", "carfax url", "vehicle history url", "history report url"],
  description: [
    "description", "vehicle description", "web ad description", "webaddescription",
    "comments", "advertisement", "ad description", "marketing description",
  ],
  photos: [
    "photo", "photos", "photo url", "photo urls", "photourls", "image", "images",
    "image url", "image urls", "picture", "pictures", "picture urls", "image links",
    "photo links", "listing photos", "vehicle photos", "vehicle images", "primary image",
  ],
  equipment: ["equipment", "equipment code", "equipmentcode", "features", "options", "installed options"],
  photosUpdatedAt: [
    "latest photo modified date", "latestphotomodifieddate", "photo updated at",
    "photos updated at", "image updated at",
  ],
  vdpUrl: ["vdp", "vdp url", "vehicle detail page", "vehicle detail url", "listing url", "detail url"],
  address: ["address", "street address", "dealer address"],
  city: ["city", "dealer city"],
  state: ["state", "province", "region", "dealer state"],
  zip: ["zip", "zipcode", "zip code", "postal code", "postcode"],
  phone: ["phone", "telephone", "dealer phone", "business phone"],
};

const ALIAS_TO_FIELD = new Map();
for (const [field, aliases] of Object.entries(FIELD_ALIASES)) {
  ALIAS_TO_FIELD.set(normalizeHeader(field), field);
  for (const alias of aliases) ALIAS_TO_FIELD.set(normalizeHeader(alias), field);
}

const KNOWN_MAKES = new Set(
  [
    "Acura", "Alfa Romeo", "Aston Martin", "Audi", "Bentley", "BMW", "Buick",
    "BYD", "Cadillac", "Chevrolet", "Chrysler", "Dodge", "Fiat", "Ford",
    "Genesis", "GMC", "Honda", "Hyundai", "Infiniti", "Isuzu", "Jaguar",
    "Jeep", "Kia", "Lamborghini", "Land Rover", "Lexus", "Lincoln", "Lotus",
    "Lucid", "Maserati", "Mazda", "McLaren", "Mercedes-Benz", "Mercedes Benz",
    "Mercury", "Mini", "Mitsubishi", "Nissan", "Oldsmobile", "Peugeot", "Plymouth",
    "Polestar", "Pontiac", "Porsche", "Ram", "Rivian", "Rolls-Royce", "Saab",
    "Saturn", "Scion", "Smart", "Subaru", "Suzuki", "Tesla", "Toyota",
    "Volkswagen", "Volvo", "Hummer", "Karma", "Fisker", "Freightliner",
    "International", "Kenworth", "Peterbilt", "Western Star", "Workhorse",
  ].map(normalizeHeader)
);

const isValidVin = (value) => /^[A-HJ-NPR-Z0-9]{17}$/i.test(String(value ?? "").trim());

const parseNumber = (value) => {
  const text = cleanText(value);
  if (text === null) return null;
  const negative = /^\(.*\)$/.test(text);
  const cleaned = text.replace(/[,$\s()]/g, "").replace(/[^0-9.+-]/g, "");
  if (!cleaned || !/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(cleaned)) return null;
  const number = Number(cleaned) * (negative ? -1 : 1);
  return Number.isFinite(number) ? Math.round(number) : null;
};

const parseBoolean = (value) => {
  const text = cleanText(value);
  if (text === null) return null;
  const normalized = text.toLowerCase();
  if (["yes", "true", "1", "y", "certified", "cpo"].includes(normalized)) return true;
  if (["no", "false", "0", "n", "not certified", "non-certified"].includes(normalized)) return false;
  return null;
};

const splitList = (value) => {
  const text = cleanText(value);
  if (text === null) return [];
  const values = text
    .split(/[,;|\r\n]+/)
    .map((item) => item.trim())
    .filter(Boolean);
  return [...new Set(values)];
};

const parsePhotoDate = (value) => {
  const text = cleanText(value);
  if (!text) return null;

  const date = new Date(text);
  if (!Number.isNaN(date.getTime())) return date;

  const match = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?$/);
  if (!match) return null;
  const [, month, day, year, hour = "0", minute = "0"] = match;
  const parsed = new Date(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const isImageUrl = (value) => {
  const text = String(value ?? "");
  const urls = text.match(/https?:\/\/[^\s,;|<>"']+/gi) || [];
  return urls.some((candidate) => {
    try {
      const parsed = new URL(candidate.replace(/[),.]+$/, ""));
      return /\.(?:jpe?g|png|webp|gif|bmp|avif|heic|tiff?)(?:$|\?)/i.test(parsed.pathname + parsed.search) ||
        /(?:image|images|photo|photos|picture|pictures)/i.test(parsed.hostname + parsed.pathname);
    } catch {
      return false;
    }
  });
};

const extractInventoryUrl = (description) => {
  const text = String(description ?? "");
  const urls = text.match(/https?:\/\/[^\s'"<>]+/gi) || [];
  return urls.map((url) => url.replace(/[),.]+$/, "")).find((url) => /\/inventory\//i.test(url)) || null;
};

const getCell = (row, field) => cleanText(row?.[field]);

const mapDealer = (row, inferredName = null) => {
  const feedName = getCell(row, "dealerName");
  const configuredName = cleanText(process.env.DEFAULT_DEALER_NAME);
  const descriptionName = cleanText(inferredName);
  const name = feedName || configuredName || descriptionName || null;

  return {
    id: parseNumber(row?.dealerId ?? row?.DealerID ?? row?.["Dealer ID"] ?? process.env.DEFAULT_DEALER_ID),
    name,
    // Track the source so an inferred marketing name does not overwrite a
    // verified dealer name already stored in PostgreSQL.
    nameSource: feedName ? "feed" : configuredName ? "environment" : descriptionName ? "description" : null,
    address: getCell(row, "address"),
    city: getCell(row, "city"),
    state: getCell(row, "state"),
    zip: getCell(row, "zip"),
    phone: getCell(row, "phone"),
  };
};


// Extract drivetrain only when the description explicitly names a common
// drivetrain term. Do not infer it from the vehicle make/model.
const extractDriveTrain = (description) => {
  const text = String(description ?? "");
  const patterns = [
    [/\bAWD\b|all[- ]wheel drive/i, "AWD"],
    [/\b4WD\b|four[- ]wheel drive/i, "4WD"],
    [/\b4x4\b/i, "4WD"],
    [/\bFWD\b|front[- ]wheel drive/i, "FWD"],
    [/\bRWD\b|rear[- ]wheel drive/i, "RWD"],
  ];
  for (const [pattern, value] of patterns) if (pattern.test(text)) return value;
  return null;
};

const mapVehicle = (row, dealerId) => {
  const vin = String(row?.vin ?? "").trim().toUpperCase().replace(/[\s-]+/g, "");
  const year = parseNumber(row?.year);
  const make = getCell(row, "make");
  const model = getCell(row, "model");
  const description = getCell(row, "description");
  // DealerCenter PhotoURLs cells commonly contain several URLs separated
  // by spaces. Extract complete HTTP(S) URLs rather than splitting on spaces,
  // which can break URL query strings or leave the whole cell invalid.
  const photoText = String(row?.photos ?? "");
  const photoValues = photoText.match(/https?:\/\/[^\s,;|<>"']+/gi) || [];
  const photos = [...new Set(photoValues.map((value) => value.replace(/[),.;]+$/, "")).filter((value) => {
    try {
      const url = new URL(value);
      return ["http:", "https:"].includes(url.protocol);
    } catch {
      return false;
    }
  }))];

  return {
    vin,
    dealerId,
    stockNumber: getCell(row, "stockNumber"),
    year,
    make,
    model,
    trim: getCell(row, "trim"),
    odometer: parseNumber(row?.odometer),
    price: parseNumber(row?.price),
    exteriorColor: getCell(row, "exteriorColor"),
    interiorColor: getCell(row, "interiorColor"),
    transmission: getCell(row, "transmission"),
    bodyStyle: getCell(row, "bodyStyle"),
    condition: getCell(row, "condition"),
    certified: parseBoolean(row?.certified),
    engine: getCell(row, "engine"),
    driveTrain: getCell(row, "driveTrain") || extractDriveTrain(description),
    fuelType: getCell(row, "fuelType"),
    carfaxUrl: getCell(row, "carfaxUrl"),
    description,
    photos,
    equipment: splitList(row?.equipment),
    photosUpdatedAt: parsePhotoDate(row?.photosUpdatedAt),
    vdpUrl: getCell(row, "vdpUrl") || extractInventoryUrl(description),
    isActive: true,
    lastSeenAt: new Date(),
  };
};

const isPlausibleYear = (value) => {
  const number = Number(String(value ?? "").trim());
  return Number.isInteger(number) && number >= 1886 && number <= CURRENT_YEAR + 2;
};

const nonEmptyRatio = (values, predicate) => {
  if (!values.length) return 0;
  return values.filter((value) => cleanText(value) !== null && predicate(value)).length / values.length;
};

const isHeaderRow = (row) => {
  if (!Array.isArray(row) || !row.length) return false;
  const recognized = row.filter((cell) => ALIAS_TO_FIELD.has(normalizeHeader(cell))).length;
  const containsDataVin = row.some(isValidVin);
  const containsYearValue = row.some(isPlausibleYear);
  return recognized >= 2 && !containsDataVin && !containsYearValue;
};

const mapHeaderRow = (headers, values) => {
  const record = {};
  const photoValues = [];
  const equipmentValues = [];

  headers.forEach((header, index) => {
    const normalizedHeader = normalizeHeader(header);
    let field = ALIAS_TO_FIELD.get(normalizedHeader);

    // Suppliers sometimes split image URLs or options across numbered columns
    // (Photo1, Image_02, Equipment 1, Option2, and similar names).
    if (!field && /^(?:photo|photos|image|images|picture|pictures)(?:url|link)?\d+$/.test(normalizedHeader)) {
      field = "photos";
    }
    if (!field && /^(?:equipment|feature|option)(?:code)?\d+$/.test(normalizedHeader)) {
      field = "equipment";
    }
    if (!field) return;

    const value = values[index] ?? "";
    if (field === "photos") {
      if (cleanText(value)) photoValues.push(String(value));
      return;
    }
    if (field === "equipment") {
      if (cleanText(value)) equipmentValues.push(String(value));
      return;
    }

    if (record[field] === undefined || !cleanText(record[field])) record[field] = value;
  });

  if (photoValues.length) record.photos = photoValues.join(",");
  if (equipmentValues.length) record.equipment = equipmentValues.join(",");
  return record;
};

const makeDealerCenterProfile = (matrix) => {
  const sample = matrix.filter((row) => Array.isArray(row) && row.length > 0).slice(0, 25);
  // This known DealerCenter export has 20 required-position columns plus up to
  // four optional trailing columns. Some exports omit blank trailing cells.
  if (!sample.length || sample.some((row) => row.length < 20 || row.length > 24)) return null;

  const ratioAt = (index, predicate) => nonEmptyRatio(sample.map((row) => row[index]), predicate);
  const numericDealerIdRatio = ratioAt(0, (value) => /^\d{3,15}$/.test(String(value).trim()));
  const vinRatio = ratioAt(2, isValidVin);
  const yearRatio = ratioAt(6, isPlausibleYear);
  const makeRatio = ratioAt(4, (value) => String(value).trim().length >= 2);
  const modelRatio = ratioAt(5, (value) => String(value).trim().length >= 1);
  const imageRatio = ratioAt(19, isImageUrl);

  if (
    numericDealerIdRatio < 0.8 || vinRatio < 0.8 || yearRatio < 0.8 ||
    makeRatio < 0.8 || modelRatio < 0.8
  ) return null;

  return {
    id: "dealercenter-24-column-headerless",
    indexes: {
      dealerId: 0,
      vin: 2,
      stockNumber: 3,
      make: 4,
      model: 5,
      year: 6,
      trim: 7,
      bodyStyle: 8,
      odometer: 9,
      engine: 10,
      fuelType: 12,
      transmission: 13,
      price: 14,
      exteriorColor: 15,
      interiorColor: 16,
      equipment: 17,
      description: 18,
      photos: 19,
    },
  };
};

const inferDealerNameFromDescriptions = (records) => {
  const names = records
    .map((row) => String(row.description ?? "").match(/\bWelcome to\s+([^—–!<\r\n]+?)(?:\s+[—–-]|!|<br|,\s*your trusted|$)/i)?.[1]?.trim())
    .filter(Boolean);
  if (!names.length) return null;
  const counts = new Map();
  for (const name of names) counts.set(name, (counts.get(name) || 0) + 1);
  const [bestName, count] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  return count / names.length >= 0.8 ? bestName : null;
};

const mapProfileRows = (matrix, profile) =>
  matrix.map((values) => {
    const record = {};
    for (const [field, index] of Object.entries(profile.indexes)) record[field] = values[index] ?? "";
    return record;
  });

const inferColumnIndex = (matrix, predicate, minimumRatio = 0.8) => {
  const width = Math.max(0, ...matrix.map((row) => row.length));
  let best = null;
  for (let index = 0; index < width; index++) {
    const values = matrix.map((row) => row[index] ?? "");
    const ratio = nonEmptyRatio(values, predicate);
    if (ratio >= minimumRatio && (!best || ratio > best.ratio)) best = { index, ratio };
  }
  return best?.index ?? null;
};

const genericHeaderlessRows = (matrix) => {
  const records = matrix.map(() => ({}));
  const width = Math.max(0, ...matrix.map((row) => row.length));
  const assignColumn = (field, index) => {
    if (index === null || index < 0 || index >= width) return;
    matrix.forEach((values, rowIndex) => { records[rowIndex][field] = values[index] ?? ""; });
  };

  const vinIndex = inferColumnIndex(matrix, isValidVin, 0.8);
  const yearIndex = inferColumnIndex(matrix, isPlausibleYear, 0.8);
  const isImageCell = isImageUrl;
  const photoIndexes = [];
  for (let index = 0; index < width; index++) {
    const values = matrix.map((row) => row[index] ?? "");
    if (nonEmptyRatio(values, isImageCell) >= 0.25) photoIndexes.push(index);
  }
  const descriptionIndex = inferColumnIndex(matrix, (value) => String(value).length > 120 && /[a-z]{4}/i.test(String(value)), 0.6);

  assignColumn("vin", vinIndex);
  assignColumn("year", yearIndex);
  if (photoIndexes.length) {
    matrix.forEach((values, rowIndex) => {
      records[rowIndex].photos = photoIndexes
        .map((index) => values[index] ?? "")
        .filter((value) => cleanText(value))
        .join(",");
    });
  }
  assignColumn("description", descriptionIndex);

  // A high-confidence make column is identified against a broad automotive make list.
  let makeIndex = null;
  for (let index = 0; index < width; index++) {
    const values = matrix.map((row) => row[index] ?? "");
    const ratio = nonEmptyRatio(values, (value) => KNOWN_MAKES.has(normalizeHeader(value)));
    if (ratio >= 0.6) {
      makeIndex = index;
      break;
    }
  }
  if (makeIndex !== null) {
    assignColumn("make", makeIndex);
    const nextIndex = makeIndex + 1;
    if (nextIndex < width && nextIndex !== yearIndex) assignColumn("model", nextIndex);
  }

  // Headerless stock identifiers often contain both letters and digits. Search
  // all otherwise-unmapped columns, then prefer the one closest to the VIN.
  // This is intentionally conservative: numeric-only columns can be dealer IDs,
  // prices, mileage, or stock numbers and are not guessed without a profile.
  const modelIndex = makeIndex !== null && makeIndex + 1 < width ? makeIndex + 1 : null;
  const used = new Set([
    vinIndex,
    yearIndex,
    ...photoIndexes,
    descriptionIndex,
    makeIndex,
    modelIndex,
  ].filter((value) => value !== null));

  const stockCandidates = [];
  for (let index = 0; index < width; index++) {
    if (used.has(index)) continue;
    const values = matrix.map((row) => String(row[index] ?? "").trim());
    const nonBlank = values.filter(Boolean);
    const uniqueRatio = nonBlank.length ? new Set(nonBlank).size / nonBlank.length : 0;
    const stockLike = (value) => {
      const text = String(value ?? "").trim();
      return /^[A-Z0-9-]{3,18}$/i.test(text) &&
        /[A-Z]/i.test(text) && /\d/.test(text) &&
        !isValidVin(text) && !isPlausibleYear(text) &&
        !KNOWN_MAKES.has(normalizeHeader(text));
    };
    const ratio = nonEmptyRatio(values, stockLike);
    if (ratio >= 0.8 && uniqueRatio >= 0.7) {
      stockCandidates.push({ index, ratio, distance: vinIndex === null ? Infinity : Math.abs(index - vinIndex) });
    }
  }

  stockCandidates.sort((a, b) => a.distance - b.distance || b.ratio - a.ratio);
  if (stockCandidates.length && (
    stockCandidates.length === 1 ||
    stockCandidates[0].distance < stockCandidates[1].distance ||
    stockCandidates[0].ratio > stockCandidates[1].ratio + 0.05
  )) {
    assignColumn("stockNumber", stockCandidates[0].index);
  }


  // A dealer ID usually repeats across many vehicles, unlike a unique stock
  // number. Infer only a clearly repeated numeric identifier; otherwise require
  // a header or DEFAULT_DEALER_ID instead of guessing.
  const dealerCandidates = [];
  for (let index = 0; index < width; index++) {
    if (used.has(index)) continue;
    const values = matrix.map((row) => String(row[index] ?? "").trim()).filter(Boolean);
    if (!values.length || values.some((value) => !/^\d{3,15}$/.test(value))) continue;
    const unique = new Set(values);
    const uniqueRatio = unique.size / values.length;
    if (unique.size <= Math.max(3, Math.ceil(values.length * 0.08)) && uniqueRatio <= 0.2) {
      dealerCandidates.push({ index, uniqueCount: unique.size, uniqueRatio });
    }
  }
  dealerCandidates.sort((a, b) => a.uniqueRatio - b.uniqueRatio || a.uniqueCount - b.uniqueCount);
  const dealerIndex = dealerCandidates.length === 1 ||
    (dealerCandidates.length > 1 && dealerCandidates[0].uniqueRatio + 0.01 < dealerCandidates[1].uniqueRatio)
    ? dealerCandidates[0].index
    : null;
  assignColumn("dealerId", dealerIndex);

  // High-confidence categorical fields can be inferred without headings.
  const inferCategorical = (field, allowedValues, minRatio = 0.65) => {
    const allowed = new Set(allowedValues.map(normalizeHeader));
    const index = inferColumnIndex(matrix, (value) => allowed.has(normalizeHeader(value)), minRatio);
    if (index !== null && !used.has(index)) {
      assignColumn(field, index);
      used.add(index);
    }
  };

  inferCategorical("bodyStyle", ["sedan", "suv", "sport utility", "coupe", "convertible", "pickup", "truck", "van", "minivan", "wagon", "hatchback", "crossover", "roadster"]);
  inferCategorical("transmission", ["automatic", "manual", "cvt", "automatic cvt", "dual clutch", "single speed", "unknown"]);
  inferCategorical("fuelType", ["gasoline", "gas", "diesel", "electric", "hybrid", "plug-in hybrid", "flex fuel", "e85", "hydrogen"]);
  inferCategorical("condition", ["new", "used", "certified pre-owned", "certified", "cpo"]);
  inferCategorical("exteriorColor", ["black", "white", "silver", "gray", "grey", "red", "blue", "green", "brown", "beige", "gold", "orange", "yellow", "purple", "burgundy", "maroon"]);
  inferCategorical("interiorColor", ["black", "white", "silver", "gray", "grey", "red", "blue", "green", "brown", "beige", "tan", "cream", "charcoal"]);

  // Engine descriptions are distinctive text values (e.g. V6 3.5 Liter or
  // Dual Electric Motors), unlike free-form descriptions or option lists.
  const engineIndex = inferColumnIndex(matrix, (value) =>
    /\b(?:v[0-9]|i[0-9]|inline\s*[0-9]|flat\s*[0-9]|\d(?:\.\d)?\s*(?:liter|l)\b|electric\s+motor)\b/i.test(String(value)), 0.6);
  if (engineIndex !== null && !used.has(engineIndex)) {
    assignColumn("engine", engineIndex);
    used.add(engineIndex);
  }

  // A VDP URL can be identified by common vehicle-detail path patterns.
  const vdpIndex = inferColumnIndex(matrix, (value) => {
    const text = String(value ?? "");
    return /https?:\/\//i.test(text) && /\/(?:inventory|vehicle|vehicles|details?)\//i.test(text) && !isImageUrl(text);
  }, 0.5);
  if (vdpIndex !== null && !used.has(vdpIndex)) assignColumn("vdpUrl", vdpIndex);

  return records;
};

const normalizeFeedMatrix = (matrix) => {
  if (!Array.isArray(matrix) || matrix.length === 0) {
    throw new Error("The inventory file contains no data rows.");
  }

  if (isHeaderRow(matrix[0])) {
    const headers = matrix[0];
    const valuesRows = matrix.slice(1).filter((row) => row.some((cell) => String(cell ?? "").trim() !== ""));
    const records = valuesRows.map((values) => mapHeaderRow(headers, values));

    // Even in a headered file, fill only high-confidence missing fields from values.
    const inferred = genericHeaderlessRows(valuesRows);
    for (let rowIndex = 0; rowIndex < records.length; rowIndex++) {
      for (const [field, value] of Object.entries(inferred[rowIndex] || {})) {
        if (records[rowIndex][field] === undefined || !cleanText(records[rowIndex][field])) {
          if (cleanText(value)) records[rowIndex][field] = value;
        }
      }
    }

    return { records, headerDetected: true, profile: "header-alias-mapping" };
  }

  const profile = makeDealerCenterProfile(matrix);
  if (profile) {
    return {
      records: mapProfileRows(matrix, profile),
      headerDetected: false,
      profile: profile.id,
    };
  }

  const records = genericHeaderlessRows(matrix);
  const requiredCoverage = records.filter((row) =>
    isValidVin(row.vin) && isPlausibleYear(row.year) && cleanText(row.make) && cleanText(row.model)
  ).length / records.length;

  if (requiredCoverage < 0.8) {
    throw new Error(
      "This file has no recognizable header and does not match a supported headerless layout. " +
      "VIN/year/photos can be inferred when their values are unambiguous, but make/model/dealer fields " +
      "cannot be safely guessed. Provide a header row or configure a source-specific column profile."
    );
  }

  return { records, headerDetected: false, profile: "value-inferred-headerless" };
};

module.exports = {
  FIELD_ALIASES,
  normalizeHeader,
  normalizeFeedMatrix,
  inferDealerNameFromDescriptions,
  mapDealer,
  mapVehicle,
  isValidVin,
  isPlausibleYear,
};
