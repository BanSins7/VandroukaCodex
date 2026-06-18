$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Java = "C:\Program Files\Eclipse Adoptium\jdk-21.0.11.10-hotspot\bin\java.exe"
$Jar = Join-Path $Root "otp-shaded.jar"
$Graph = Join-Path $Root "graph.obj"

if (!(Test-Path $Java)) {
  throw "Java 21 was not found at $Java"
}

if (!(Test-Path $Jar)) {
  throw "OpenTripPlanner jar is missing: $Jar"
}

if (!(Test-Path $Graph)) {
  throw "OTP graph is missing: $Graph. Run .\tools\otp-belarus\build.ps1 first."
}

& $Java -Xmx4G -jar $Jar --load --serve --port 8080 $Root

