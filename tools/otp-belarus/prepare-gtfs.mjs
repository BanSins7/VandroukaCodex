import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const root = path.dirname(new URL(import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, "$1");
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
  const lines = fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/).filter(Boolean);
  const header = lines[0]?.split(",") ?? [];
  const idIndex = header.indexOf(idName);

  if (idIndex < 0) {
    throw new Error(`${fileName} does not contain ${idName}`);
  }

  const seen = new Set();
  const duplicates = [];

  for (let i = 1; i < lines.length; i += 1) {
    const id = lines[i].split(",")[idIndex];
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

function zipPreparedGtfs() {
  fs.rmSync(outputZip, { force: true });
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
}

ensureSource();
copySource();
const removedStops = dedupeStops();
const serviceDates = normalizeServiceDates();
assertUniqueIds("stops.txt", "stop_id");
assertUniqueIds("routes.txt", "route_id");
assertUniqueIds("trips.txt", "trip_id");
zipPreparedGtfs();
fs.rmSync(preparedDir, { recursive: true, force: true });

console.log(`Prepared ${outputZip}`);
console.log(`Removed duplicate stops: ${removedStops.length}`);
console.log(`Normalized service dates: ${serviceDates.startDate}..${serviceDates.endDate}`);
for (const duplicate of removedStops) {
  console.log(`- ${duplicate.stopId} at source line ${duplicate.line}`);
}
