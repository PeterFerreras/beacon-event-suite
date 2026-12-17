param(
  [switch]$SkipBuild
)

$ErrorActionPreference = "Stop"

$projectRoot = Resolve-Path (Join-Path $PSScriptRoot "..\..")
$packageRoot = Join-Path $PSScriptRoot "package"
$wwwroot = Join-Path $packageRoot "wwwroot"
$zipPath = Join-Path $PSScriptRoot "beacon-event-suite-monsterasp.zip"

if (-not $SkipBuild) {
  Push-Location $projectRoot
  try {
    & npm.cmd run build:monsterasp
    if ($LASTEXITCODE -ne 0) { throw "La compilacion del frontend fallo." }
  } finally {
    Pop-Location
  }
}

$resolvedPackageRoot = [IO.Path]::GetFullPath($packageRoot)
if ($resolvedPackageRoot -ne [IO.Path]::GetFullPath((Join-Path $projectRoot "deploy\monsterasp\package"))) {
  throw "La carpeta del paquete no corresponde al proyecto."
}
if (Test-Path $packageRoot) { Remove-Item -LiteralPath $resolvedPackageRoot -Recurse -Force }
New-Item -ItemType Directory -Path $wwwroot | Out-Null

$staticOutput = Join-Path $projectRoot "dist\monsterasp"
$generatedHtml = Join-Path $staticOutput "index.monsterasp.html"
if (-not (Test-Path $generatedHtml)) {
  throw "No se genero el documento SPA de MonsterASP."
}
Copy-Item -Path (Join-Path $staticOutput "*") -Destination $wwwroot -Recurse -Force
Move-Item -LiteralPath (Join-Path $wwwroot "index.monsterasp.html") -Destination (Join-Path $wwwroot "_shell.html")
Copy-Item -LiteralPath (Join-Path $PSScriptRoot "web.config") -Destination (Join-Path $wwwroot "web.config")
Copy-Item -LiteralPath (Join-Path $PSScriptRoot "CONFIGURAR-BASE-DE-DATOS.txt") -Destination (Join-Path $wwwroot "CONFIGURAR-BASE-DE-DATOS.txt")
Copy-Item -LiteralPath (Join-Path $PSScriptRoot "CORRECCION-CONEXION-MYSQL.txt") -Destination (Join-Path $wwwroot "CORRECCION-CONEXION-MYSQL.txt")
Copy-Item -LiteralPath (Join-Path $PSScriptRoot "INSTRUCCIONES-PUBLICACION.txt") -Destination (Join-Path $wwwroot "INSTRUCCIONES-PUBLICACION.txt")

$backendTarget = Join-Path $wwwroot "backend"
New-Item -ItemType Directory -Path $backendTarget | Out-Null
foreach ($folder in @("config", "public", "src")) {
  Copy-Item -LiteralPath (Join-Path $projectRoot "backend\$folder") -Destination $backendTarget -Recurse -Force
}
$databaseEnv = Join-Path $backendTarget "config\database.env"
if (Test-Path -LiteralPath $databaseEnv) {
  Remove-Item -LiteralPath $databaseEnv -Force
}
$vendor = Join-Path $projectRoot "backend\vendor"
if (Test-Path (Join-Path $vendor "autoload.php")) {
  Copy-Item -LiteralPath $vendor -Destination $backendTarget -Recurse -Force
} else {
  Write-Warning "El ZIP no incluye las dependencias del correo de inscripcion. Ejecuta composer install --working-dir=backend --no-dev antes de empaquetar para habilitar el QR adjunto."
}
Copy-Item -LiteralPath (Join-Path $PSScriptRoot "backend.env.example") -Destination (Join-Path $backendTarget ".env.example")
$databaseTarget = Join-Path $backendTarget "database"
New-Item -ItemType Directory -Path $databaseTarget | Out-Null
Copy-Item -LiteralPath (Join-Path $projectRoot "backend\database\schema.sql") -Destination (Join-Path $databaseTarget "00-esquema-instalacion-nueva.sql")
Copy-Item -LiteralPath (Join-Path $projectRoot "backend\database\seed.sql") -Destination (Join-Path $databaseTarget "01-datos-iniciales.sql")
Copy-Item -LiteralPath (Join-Path $projectRoot "backend\database\2026-07-22-guest-types.sql") -Destination (Join-Path $databaseTarget "02-actualizacion-tipos.sql")
Copy-Item -LiteralPath (Join-Path $projectRoot "backend\database\2026-07-27-granular-permissions.sql") -Destination (Join-Path $databaseTarget "03-permisos-granulares.sql")
Copy-Item -LiteralPath (Join-Path $projectRoot "backend\database\2026-11-06-event-registration.sql") -Destination (Join-Path $databaseTarget "04-inscripcion-publica.sql")
Copy-Item -LiteralPath (Join-Path $projectRoot "backend\database\2026-12-02-registration-neighborhood.sql") -Destination (Join-Path $databaseTarget "05-sector-inscripcion.sql")
Copy-Item -LiteralPath (Join-Path $projectRoot "backend\database\2026-12-08-mail-center.sql") -Destination (Join-Path $databaseTarget "06-centro-correo.sql")
Copy-Item -LiteralPath (Join-Path $projectRoot "backend\database\2026-12-08-party-access.sql") -Destination (Join-Path $databaseTarget "07-control-fiestas.sql")

Copy-Item -LiteralPath (Join-Path $projectRoot "backend\database\2026-12-07-press-registration.sql") -Destination (Join-Path $databaseTarget "08-registro-prensa.sql")
Copy-Item -LiteralPath (Join-Path $projectRoot "backend\database\2026-12-11-press-guest-integration.sql") -Destination (Join-Path $databaseTarget "09-integracion-prensa.sql")
Copy-Item -LiteralPath (Join-Path $projectRoot "backend\database\2026-12-11-registration-audit.sql") -Destination (Join-Path $databaseTarget "10-responsable-registro.sql")
Copy-Item -LiteralPath (Join-Path $projectRoot "backend\database\2026-12-10-event-access.sql") -Destination (Join-Path $databaseTarget "11-acceso-evento.sql")
Copy-Item -LiteralPath (Join-Path $projectRoot "backend\database\2026-12-17-cedulado.sql") -Destination (Join-Path $databaseTarget "12-cedulado.sql")
Copy-Item -LiteralPath (Join-Path $projectRoot "backend\database\2026-12-17-cedulado-groups.sql") -Destination (Join-Path $databaseTarget "13-cedulado-equipos.sql")
Copy-Item -LiteralPath (Join-Path $projectRoot "backend\database\2026-12-17-cedulado-preparation.sql") -Destination (Join-Path $databaseTarget "14-cedulado-preparacion.sql")

if (Test-Path $zipPath) { Remove-Item -LiteralPath $zipPath -Force }
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zipStream = [IO.File]::Open($zipPath, [IO.FileMode]::CreateNew)
$archive = New-Object IO.Compression.ZipArchive(
  $zipStream,
  [IO.Compression.ZipArchiveMode]::Create,
  $false
)
try {
  $files = Get-ChildItem -LiteralPath $wwwroot -File -Recurse
  foreach ($file in $files) {
    $relativePath = $file.FullName.Substring($wwwroot.Length).TrimStart([char[]]@('\', '/')).Replace('\', '/')
    [IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
      $archive,
      $file.FullName,
      $relativePath,
      [IO.Compression.CompressionLevel]::Optimal
    ) | Out-Null
  }
} finally {
  $archive.Dispose()
  $zipStream.Dispose()
}

$verificationArchive = [IO.Compression.ZipFile]::OpenRead($zipPath)
try {
  $invalidEntries = @($verificationArchive.Entries | Where-Object { $_.FullName.Contains('\') })
  if ($verificationArchive.Entries.Count -eq 0 -or $invalidEntries.Count -gt 0) {
    throw "El ZIP generado esta vacio o contiene rutas incompatibles con WebFTP."
  }
  $entryCount = $verificationArchive.Entries.Count
} finally {
  $verificationArchive.Dispose()
}

Write-Host "Paquete creado: $zipPath"
Write-Host "Archivos incluidos: $entryCount"
Write-Host "Antes de publicar, configura backend/.env o backend/config/database.env."
