$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Java = if ($env:JAVA_BIN) { $env:JAVA_BIN } else { "java" }
$Jar = Join-Path $Root "otp-shaded.jar"
$Graph = Join-Path $Root "graph.obj"
$Port = if ($env:OTP_PORT) { $env:OTP_PORT } else { "8080" }

if (!(Get-Command $Java -ErrorAction SilentlyContinue)) {
  throw "Java 21+ was not found. Set JAVA_BIN or add java to PATH."
}

if (!(Test-Path $Jar)) {
  throw "OpenTripPlanner jar is missing: $Jar"
}

if (!(Test-Path $Graph)) {
  throw "OTP graph is missing: $Graph. Run .\tools\otp-belarus\build.ps1 first."
}

& $Java -Xmx4G -jar $Jar --load --serve --port $Port $Root
