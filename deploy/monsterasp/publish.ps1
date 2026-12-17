param(
  [string]$ProfilePath = (Join-Path $PSScriptRoot "site.publishSettings"),
  [uri]$PublicBaseUrl,
  [switch]$DryRun,
  [switch]$ValidateOnly
)

$ErrorActionPreference = "Stop"
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot "..\.."))
$msdeploy = Join-Path ${env:ProgramFiles} "IIS\Microsoft Web Deploy V3\msdeploy.exe"

try {
  if (!(Test-Path -LiteralPath $msdeploy)) {
    throw "Instala Microsoft Web Deploy 3 para publicar desde Windows."
  }
  if (!(Test-Path -LiteralPath $ProfilePath)) {
    throw "Falta el perfil. Guarda el .publishSettings del hosting en deploy\monsterasp\site.publishSettings."
  }
  $ProfilePath = (Resolve-Path -LiteralPath $ProfilePath).Path
  [xml]$document = Get-Content -LiteralPath $ProfilePath
  $profiles = @($document.publishData.publishProfile | Where-Object { $_.publishMethod -eq "MSDeploy" })
  if ($profiles.Count -ne 1) { throw "El archivo debe contener un unico perfil MSDeploy." }
  $profile = $profiles[0]
  $site = [string]$profile.msdeploySite
  if ($site -notmatch '^[a-zA-Z0-9_.-]+$') { throw "Nombre de sitio invalido en el perfil." }
  if (!$profile.publishUrl -or !$profile.userName -or !$profile.userPWD) {
    throw "El perfil de publicacion esta incompleto."
  }
  if ($PublicBaseUrl -and (
      !$PublicBaseUrl.IsAbsoluteUri -or $PublicBaseUrl.Scheme -ne "https" -or
      $PublicBaseUrl.AbsolutePath -ne "/" -or $PublicBaseUrl.UserInfo -or $PublicBaseUrl.Query -or $PublicBaseUrl.Fragment
    )) {
    throw "PublicBaseUrl debe ser la raiz HTTPS del sitio."
  }
  if (!(Get-Command npm.cmd -ErrorAction SilentlyContinue)) { throw "Instala Node.js para compilar." }
  if (!(Get-Command php -ErrorAction SilentlyContinue)) { throw "Instala PHP para validar el backend." }
  $phpFiles = Get-ChildItem -LiteralPath (Join-Path $projectRoot "backend") -Recurse -Filter *.php |
    Where-Object { $_.FullName -notmatch '[\\/]vendor[\\/]' }
  foreach ($file in $phpFiles) {
    & php -l $file.FullName | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Error PHP en $($file.Name)." }
  }
  if (Test-Path -LiteralPath (Join-Path $projectRoot "backend\composer.json")) {
    $tools = Join-Path $PSScriptRoot "tools"
    $composerPath = Join-Path $tools "composer.phar"
    if (!(Test-Path -LiteralPath $composerPath)) {
      New-Item -ItemType Directory -Path $tools -Force | Out-Null
      Invoke-WebRequest -UseBasicParsing -Uri 'https://getcomposer.org/download/latest-stable/composer.phar' -OutFile $composerPath
      $expectedHash = (Invoke-WebRequest -UseBasicParsing -Uri 'https://getcomposer.org/download/latest-stable/composer.phar.sha256sum').Content.Trim().Split(' ')[0]
      if ((Get-FileHash -LiteralPath $composerPath -Algorithm SHA256).Hash -ne $expectedHash) {
        Remove-Item -LiteralPath $composerPath -Force
        throw "No se pudo verificar la descarga de Composer."
      }
    }
    $phpOptions = @()
    foreach ($extension in @('gd', 'zip')) {
      & php -r "exit(extension_loaded('$extension') ? 0 : 1);"
      if ($LASTEXITCODE -ne 0) { $phpOptions += @('-d', "extension=$extension") }
    }
    & php @phpOptions $composerPath install "--working-dir=$projectRoot\backend" --no-dev --prefer-dist --no-interaction --optimize-autoloader
    if ($LASTEXITCODE -ne 0) { throw "No se pudieron preparar las dependencias PHP." }
  }
  Write-Host "Perfil validado: $site"
  if ($ValidateOnly) { exit 0 }

  & (Join-Path $PSScriptRoot "build-package.ps1")
  if ($LASTEXITCODE -ne 0) { throw "No se pudo generar el paquete." }
  $wwwroot = Join-Path $PSScriptRoot "package\wwwroot"
  $secrets = @(Get-ChildItem -LiteralPath $wwwroot -Recurse -File -Force | Where-Object {
    $_.Name -eq '.env' -or $_.Name -eq 'database.env' -or $_.Extension -eq '.publishSettings'
  })
  if ($secrets.Count) { throw "El paquete contiene configuracion privada. Publicacion cancelada." }
  $arguments = @(
    '-verb:sync',
    "-source:contentPath=$wwwroot",
    "-dest:contentPath=$site,publishSettings=$ProfilePath",
    '-enableRule:DoNotDeleteRule',
    '-skip:objectName=filePath,absolutePath=(?i)(^|[\\/])(?:\.env|database\.env)$'
  )
  if ($DryRun) { $arguments += '-whatif' }
  & $msdeploy @arguments
  if ($LASTEXITCODE -ne 0) { throw "WebDeploy no pudo completar la publicacion." }
  if ($DryRun) {
    Write-Host "Revision completada. No se aplicaron cambios al hosting."
    exit 0
  }
  $baseUrl = if ($PublicBaseUrl) { $PublicBaseUrl.AbsoluteUri.TrimEnd('/') } else { ([string]$profile.destinationAppUrl).TrimEnd('/') }
  Write-Host "Publicacion completada: $baseUrl"
  Write-Host "Las migraciones SQL se aplican aparte; este comando no modifica la base de datos."
  if ($baseUrl) {
    foreach ($endpoint in @('/api/health', '/api/db-health')) {
      try {
        $response = Invoke-RestMethod -Uri "$baseUrl$endpoint" -TimeoutSec 20
        if (!$response.ok) { throw "El endpoint no confirma disponibilidad." }
        Write-Host "OK $endpoint"
      } catch {
        Write-Warning "La subida termino, pero no se pudo verificar $endpoint. Comprueba el sitio desde tu navegador."
      }
    }
  }
} catch {
  Write-Error $_.Exception.Message
  exit 1
}
