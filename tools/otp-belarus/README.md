# OpenTripPlanner for Belarus

This module builds and runs OpenTripPlanner 2.8.1 with Belarus OSM streets and
repository GTFS schedules.

Generated or downloaded files:

- `otp-shaded.jar` - OpenTripPlanner runtime
- `belarus-latest.osm.pbf` - Geofabrik Belarus extract
- `belarus_gtfs.zip` - sanitized feed generated from `/belarus_gtfs`
- `graph.obj` - built street and transit graph

Large binaries are intentionally excluded from Git.

## Prepare inputs

macOS/Linux:

```bash
./tools/otp-belarus/setup.sh
```

Windows PowerShell:

```powershell
.\tools\otp-belarus\setup.ps1
```

## Build

macOS/Linux:

```bash
./tools/otp-belarus/build.sh
```

Windows PowerShell:

```powershell
.\tools\otp-belarus\build.ps1
```

Build needs Java 21+, Node.js, about 6 GB RAM, and can take 30-60 minutes.
`prepare-gtfs.mjs` performs these repairs before every build:

- removes duplicate stop IDs;
- updates service dates to current window;
- sets all agency timezones to `Europe/Minsk`;
- preserves quoted CSV fields correctly;
- creates ZIP on Windows, macOS, and Linux.

`build-config.json` also fixes OSM/transit timezone. Rebuild graph after changing
GTFS or either OTP config.

## Serve

macOS/Linux:

```bash
./tools/otp-belarus/serve.sh
```

Windows PowerShell:

```powershell
.\tools\otp-belarus\serve.ps1
```

Default endpoint:

```text
http://127.0.0.1:8080/otp/transmodel/v3
```

Check files and service:

```bash
./tools/otp-belarus/status.sh
```

Client environment:

```env
OTP_URL=http://127.0.0.1:8080
```

Keep OTP private. Next.js route `/api/routing/transit` proxies validated requests
server-side, preventing browser CORS and mixed-content failures.
