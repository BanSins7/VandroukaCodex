import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(root, "..", "..");
const sourceDir = path.join(repoRoot, "belarus_gtfs");
const preparedDir = path.join(root, "prepared-gtfs");
const outputZip = path.join(root, "belarus_gtfs.zip");

const requiredFiles = [
  "agency.txt",
  "calendar.txt",
  "routes.txt",
  "stops.txt",
  "stop_times.txt",
  "trips.txt",
];

function ensureSource() {
  if (!fs.existsSync(sourceDir)) {
    throw new Error(`GTFS source folder was not found: ${sourceDir}`);
  }

  for (const file of requiredFiles) {
    const filePath = path.join(sourceDir, file);
    if (!fs.existsSync(filePath)) {
      throw new Error(`GTFS required file is missing: ${filePath}`);
    }
  }
}

function copySource() {
  fs.rmSync(preparedDir, { recursive: true, force: true });
  fs.mkdirSync(preparedDir, { recursive: true });

  for (const entry of fs.readdirSync(sourceDir, { withFileTypes: true })) {
    if (entry.isFile()) {
      fs.copyFileSync(path.join(sourceDir, entry.name), path.join(preparedDir, entry.name));
    }
  }
}

function splitLines(buffer) {
  const lines = [];
  let start = 0;

  for (let i = 0; i < buffer.length; i += 1) {
    if (buffer[i] === 0x0a) {
      lines.push(buffer.subarray(start, i + 1));
      start = i + 1;
    }
  }

  if (start < buffer.length) {
    lines.push(buffer.subarray(start));
  }

  return lines;
}

function firstCsvField(line) {
  const end = line.indexOf(0x2c);
  const raw = end === -1 ? line : line.subarray(0, end);
  return raw.toString("utf8").replace(/^\uFEFF/, "").replace(/\r?\n$/, "");
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }

  if (field || row.length > 0) {
    row.push(field.replace(/\r$/, ""));
    rows.push(row);
  }
  return rows;
}

function csvField(value) {
  return /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

function serializeCsv(rows) {
  return `${rows.map((row) => row.map(csvField).join(",")).join("\n")}\n`;
}

function normalizeAgencyTimezones() {
  const agencyPath = path.join(preparedDir, "agency.txt");
  const rows = parseCsv(fs.readFileSync(agencyPath, "utf8").replace(/^\uFEFF/, ""));
  const timezoneIndex = rows[0]?.indexOf("agency_timezone") ?? -1;
  if (timezoneIndex < 0) {
    throw new Error("agency.txt must contain agency_timezone");
  }

  for (let index = 1; index < rows.length; index += 1) {
    rows[index][timezoneIndex] = "Europe/Minsk";
  }
  fs.writeFileSync(agencyPath, serializeCsv(rows), "utf8");
  return Math.max(0, rows.length - 1);
}

function dedupeStops() {
  const stopsPath = path.join(preparedDir, "stops.txt");
  const lines = splitLines(fs.readFileSync(stopsPath));
  const kept = [];
  const seen = new Set();
  const removed = [];

  lines.forEach((line, index) => {
    if (index === 0 || line.length === 0) {
      kept.push(line);
      return;
    }

    const stopId = firstCsvField(line);
    if (!stopId) {
      kept.push(line);
      return;
    }

    if (seen.has(stopId)) {
      removed.push({ stopId, line: index + 1 });
      return;
    }

    seen.add(stopId);
    kept.push(line);
  });

  fs.writeFileSync(stopsPath, Buffer.concat(kept));
  return removed;
}

function formatGtfsDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}${month}${day}`;
}

function normalizeServiceDates() {
  const now = new Date();
  const start = new Date(now);
  start.setDate(start.getDate() - 30);
  const end = new Date(now);
  end.setFullYear(end.getFullYear() + 3);

  const startDate = formatGtfsDate(start);
  const endDate = formatGtfsDate(end);
  const calendarPath = path.join(preparedDir, "calendar.txt");
  const feedInfoPath = path.join(preparedDir, "feedinfo.txt");

  const calendarLines = fs.readFileSync(calendarPath, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/);
  const calendarHeader = calendarLines[0].split(",");
  const startIndex = calendarHeader.indexOf("start_date");
  const endIndex = calendarHeader.indexOf("end_date");

  if (startIndex < 0 || endIndex < 0) {
    throw new Error("calendar.txt must contain start_date and end_date columns");
  }

  const normalizedCalendar = calendarLines.map((line, index) => {
    if (index === 0 || !line) {
      return line;
    }

    const row = line.split(",");
    row[startIndex] = startDate;
    row[endIndex] = endDate;
    return row.join(",");
  });

  fs.writeFileSync(calendarPath, normalizedCalendar.join("\n"), "utf8");

  if (fs.existsSync(feedInfoPath)) {
    const feedInfoLines = fs.readFileSync(feedInfoPath, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/);
    const feedInfoHeader = feedInfoLines[0].split(",");
    const feedStartIndex = feedInfoHeader.indexOf("feed_start_date");
    const feedEndIndex = feedInfoHeader.indexOf("feed_end_date");

    if (feedStartIndex >= 0 && feedEndIndex >= 0) {
      const normalizedFeedInfo = feedInfoLines.map((line, index) => {
        if (index === 0 || !line) {
          return line;
        }

        const row = line.split(",");
        row[feedStartIndex] = startDate;
        row[feedEndIndex] = endDate;
        return row.join(",");
      });

      fs.writeFileSync(feedInfoPath, normalizedFeedInfo.join("\n"), "utf8");
    }
  }

  return { startDate, endDate };
}

function assertUniqueIds(fileName, idName) {
  const filePath = path.join(preparedDir, fileName);
  const rows = parseCsv(fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, ""));
  const header = rows[0] ?? [];
  const idIndex = header.indexOf(idName);

  if (idIndex < 0) {
    throw new Error(`${fileName} does not contain ${idName}`);
  }

  const seen = new Set();
  const duplicates = [];

  for (let i = 1; i < rows.length; i += 1) {
    const id = rows[i][idIndex];
    if (seen.has(id)) {
      duplicates.push({ id, line: i + 1 });
    } else {
      seen.add(id);
    }
  }

  if (duplicates.length > 0) {
    throw new Error(`${fileName} still contains duplicate ${idName}: ${JSON.stringify(duplicates.slice(0, 10))}`);
  }
}

function readCsvTable(fileName) {
  const rows = parseCsv(
    fs.readFileSync(path.join(preparedDir, fileName), "utf8").replace(/^\uFEFF/, "")
  );
  const header = rows[0] ?? [];
  return rows.slice(1).map((row) =>
    Object.fromEntries(header.map((name, index) => [name, row[index] ?? ""]))
  );
}

function assertReferences(sourceFile, sourceColumn, targetFile, targetColumn) {
  const sourceRows = readCsvTable(sourceFile);
  const targetIds = new Set(readCsvTable(targetFile).map((row) => row[targetColumn]));
  const missing = [...new Set(
    sourceRows.map((row) => row[sourceColumn]).filter((id) => id && !targetIds.has(id))
  )];

  if (missing.length > 0) {
    throw new Error(
      `${sourceFile}.${sourceColumn} references missing ${targetFile}.${targetColumn}: ` +
      JSON.stringify(missing.slice(0, 10))
    );
  }
}

function zipPreparedGtfs() {
  fs.rmSync(outputZip, { force: true });
  if (process.platform === "win32") {
    const sourceGlob = path.join(preparedDir, "*").replaceAll("'", "''");
    const destination = outputZip.replaceAll("'", "''");
    execFileSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        `Compress-Archive -Path '${sourceGlob}' -DestinationPath '${destination}' -Force`,
      ],
      { stdio: "inherit" },
    );
    return;
  }

  execFileSync("zip", ["-q", "-r", outputZip, "."], {
    cwd: preparedDir,
    stdio: "inherit",
  });
}

ensureSource();
copySource();
const removedStops = dedupeStops();
const normalizedAgencies = normalizeAgencyTimezones();
const serviceDates = normalizeServiceDates();
assertUniqueIds("stops.txt", "stop_id");
assertUniqueIds("routes.txt", "route_id");
assertUniqueIds("trips.txt", "trip_id");
assertReferences("routes.txt", "agency_id", "agency.txt", "agency_id");
assertReferences("trips.txt", "route_id", "routes.txt", "route_id");
assertReferences("trips.txt", "service_id", "calendar.txt", "service_id");
assertReferences("stop_times.txt", "trip_id", "trips.txt", "trip_id");
assertReferences("stop_times.txt", "stop_id", "stops.txt", "stop_id");
assertReferences("frequencies.txt", "trip_id", "trips.txt", "trip_id");
zipPreparedGtfs();
fs.rmSync(preparedDir, { recursive: true, force: true });

console.log(`Prepared ${outputZip}`);
console.log(`Removed duplicate stops: ${removedStops.length}`);
console.log(`Normalized agency timezones: ${normalizedAgencies}`);
console.log(`Normalized service dates: ${serviceDates.startDate}..${serviceDates.endDate}`);
for (const duplicate of removedStops) {
  console.log(`- ${duplicate.stopId} at source line ${duplicate.line}`);
}
