# Local OpenTripPlanner for Vandrouka

This folder contains local OpenTripPlanner assets for Belarus routing.

Downloaded:
- `otp-shaded.jar` - OpenTripPlanner 2.8.1
- `belarus-latest.osm.pbf` - Belarus OSM extract from Geofabrik
- `belarus_gtfs.zip` - prepared GTFS feed built from the repository `belarus_gtfs` folder
- `graph.obj` - built OTP graph with OSM streets and GTFS public transport schedules

OpenStreetMap data alone is not enough for transit routing. OTP also needs GTFS schedules.
This setup uses the repository-level `belarus_gtfs` folder as the source feed.

`prepare-gtfs.mjs` creates the working `belarus_gtfs.zip` without modifying the source folder:
- removes duplicate `stop_id` rows that make OTP fail the import;
- normalizes stale GTFS service dates into the current routing window;
- keeps only one OTP-readable GTFS source in this folder.

## Build

Run from repository root:

```powershell
.\tools\otp-belarus\build.ps1
```

The script prepares `belarus_gtfs.zip` and then builds `graph.obj`. A full Belarus build can take tens of minutes.

## Serve

After a successful build:

```powershell
.\tools\otp-belarus\serve.ps1
```

OTP will be available at:

```text
http://localhost:8080
```

The client uses OTP GraphQL:

```text
http://localhost:8080/otp/transmodel/v3
```

The client is configured with:

```env
NEXT_PUBLIC_OTP_URL=http://localhost:8080
```
