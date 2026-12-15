<#
  actualizar.ps1 - Pone en su lugar los archivos que descargaste del chat, prueba y compila.

  USO (desde la carpeta del proyecto, donde esta package.json):
    .\actualizar.ps1                 copia los archivos, corre las pruebas y compila
    .\actualizar.ps1 -SoloVer        solo muestra que haria; no cambia nada
    .\actualizar.ps1 -Deshacer       vuelve a la version anterior (usa la carpeta "respaldo")
    .\actualizar.ps1 -Horas 48       busca archivos descargados en las ultimas 48 horas (por defecto 12)
    .\actualizar.ps1 -Origen "D:\Descargas"   si descargas en otra carpeta

  QUE HACE
    - Busca en tu carpeta de Descargas (y dentro de los .zip recientes) los archivos del proyecto
      por su nombre y los copia a su lugar: src, src\lib o database.
    - Si un archivo se descargo dos veces ("App (1).tsx"), usa el mas reciente.
    - Antes de reemplazar algo, guarda la version anterior en la carpeta "respaldo".
    - Corre "npm test" y "npm run build" y te dice si todo salio bien.

  QUE NO HACE
    - NO ejecuta los scripts .sql: esos los pegas tu en el SQL Editor de Supabase.
    - Solo toca archivos con nombres conocidos del proyecto; ignora todo lo demas.
#>
param(
  [string]$Origen = (Join-Path $HOME 'Downloads'),
  [int]$Horas = 12,
  [switch]$SoloVer,
  [switch]$SinPruebas,
  [switch]$Deshacer
)

$ErrorActionPreference = 'Stop'
$raiz = (Get-Location).Path

if (-not (Test-Path (Join-Path $raiz 'package.json')) -or -not (Test-Path (Join-Path $raiz 'src'))) {
  Write-Host 'Ejecuta este script dentro de la carpeta del proyecto (donde esta package.json).' -ForegroundColor Red
  exit 1
}

$npm = 'npm'
if ($env:OS -eq 'Windows_NT') { $npm = 'npm.cmd' }

function Titulo([string]$texto) {
  Write-Host ''
  Write-Host $texto -ForegroundColor Cyan
}

# ---------------------------------------------------------------- deshacer
if ($Deshacer) {
  $carpetaResp = Join-Path $raiz 'respaldo'
  $ultimo = $null
  if (Test-Path $carpetaResp) {
    $ultimo = Get-ChildItem $carpetaResp -Directory | Sort-Object Name -Descending | Select-Object -First 1
  }
  if (-not $ultimo) {
    Write-Host 'No hay respaldos para restaurar.' -ForegroundColor Yellow
    exit 0
  }
  Titulo ('Restaurando el respaldo ' + $ultimo.Name)
  foreach ($a in (Get-ChildItem $ultimo.FullName -Recurse -File)) {
    $rel = $a.FullName.Substring($ultimo.FullName.Length).TrimStart('\', '/')
    $destino = Join-Path $raiz $rel
    if ($SoloVer) {
      Write-Host ('  restauraria  ' + $rel)
    } else {
      New-Item -ItemType Directory -Force -Path (Split-Path $destino) | Out-Null
      Copy-Item $a.FullName $destino -Force
      Write-Host ('  restaurado   ' + $rel) -ForegroundColor Green
    }
  }
  exit 0
}

# ---------------------------------------------------------------- nombres conocidos
$deSrc = @(
  'App.tsx', 'Auth.tsx', 'AjustePrecios.tsx', 'Bloque.tsx', 'Calculadora.tsx', 'CambiarClave.tsx',
  'Categorias.tsx', 'CrearNegocio.tsx', 'Cuenta.tsx', 'ImportarExcel.tsx', 'Inventario.tsx',
  'NuevaClave.tsx', 'Precios.tsx', 'ui.tsx', 'index.css'
)
$deLib = @(
  'ajuste.ts', 'ajuste.test.ts', 'articulo.ts', 'articulo.test.ts', 'calculos.ts', 'calculos.test.ts',
  'clave.ts', 'clave.test.ts', 'datos.ts', 'equilibrio.ts', 'equilibrio.test.ts', 'errores.ts',
  'formato.ts', 'importar.ts', 'importar.test.ts', 'negocio.ts', 'negocio.test.ts', 'precios.ts',
  'precios.test.ts', 'stock.ts', 'stock.test.ts', 'supabase.ts', 'useAccion.ts', 'util.ts'
)

function DestinoDe([string]$nombre) {
  if ($nombre -match '^\d{3}_.+\.sql$') { return (Join-Path 'database' $nombre) }
  if ($deSrc -contains $nombre) { return (Join-Path 'src' $nombre) }
  if ($deLib -contains $nombre) { return (Join-Path (Join-Path 'src' 'lib') $nombre) }
  return $null
}

# "App (1).tsx" -> "App.tsx"  (el navegador agrega (1) cuando descargas dos veces)
function NombreLimpio([string]$nombre) {
  return ($nombre -replace ' \(\d+\)(?=\.[^.]+$)', '')
}

# ---------------------------------------------------------------- buscar archivos
if (-not (Test-Path $Origen)) {
  Write-Host ('No encuentro la carpeta de descargas: ' + $Origen) -ForegroundColor Red
  Write-Host 'Indica la tuya con:  .\actualizar.ps1 -Origen "D:\Descargas"'
  exit 1
}

$limite = (Get-Date).AddHours(-$Horas)
$temporales = @()
$candidatos = @()
$candidatos += @(Get-ChildItem $Origen -File | Where-Object { $_.LastWriteTime -ge $limite })

foreach ($zip in @(Get-ChildItem $Origen -Filter '*.zip' -File | Where-Object { $_.LastWriteTime -ge $limite })) {
  $tmp = Join-Path ([System.IO.Path]::GetTempPath()) ('actualizar_' + [guid]::NewGuid().ToString('N'))
  Expand-Archive -Path $zip.FullName -DestinationPath $tmp -Force
  $temporales += $tmp
  $candidatos += @(Get-ChildItem $tmp -File -Recurse)
}

$elegidos = @{}
$ignorados = @()
foreach ($f in $candidatos) {
  $destino = DestinoDe (NombreLimpio $f.Name)
  if ($destino) {
    if (-not $elegidos.ContainsKey($destino) -or $f.LastWriteTime -gt $elegidos[$destino].LastWriteTime) {
      $elegidos[$destino] = $f
    }
  } elseif (@('.ts', '.tsx', '.css', '.sql') -contains $f.Extension.ToLower()) {
    $ignorados += $f.Name
  }
}

if ($elegidos.Count -eq 0) {
  Write-Host ('No encontre archivos del proyecto descargados en las ultimas ' + $Horas + ' horas en ' + $Origen) -ForegroundColor Yellow
  Write-Host 'Descargalos desde el chat y vuelve a ejecutar, o usa -Horas 48 para buscar mas atras.'
  foreach ($t in $temporales) { Remove-Item $t -Recurse -Force -ErrorAction SilentlyContinue }
  exit 0
}

# ---------------------------------------------------------------- copiar
$sello = Get-Date -Format 'yyyyMMdd-HHmmss'
$carpetaRespaldo = Join-Path (Join-Path $raiz 'respaldo') $sello
$copiados = 0
$iguales = 0
$sqlNuevos = @()

Titulo ($(if ($SoloVer) { 'Esto haria (simulacion):' } else { 'Copiando archivos:' }))
foreach ($destino in ($elegidos.Keys | Sort-Object)) {
  $fuente = $elegidos[$destino]
  $rutaDestino = Join-Path $raiz $destino
  $existe = Test-Path $rutaDestino

  if ($existe -and ((Get-FileHash $rutaDestino).Hash -eq (Get-FileHash $fuente.FullName).Hash)) {
    $iguales++
    continue
  }

  $accion = 'crear'
  if ($existe) { $accion = 'reemplazar' }

  if ($SoloVer) {
    Write-Host ('  ' + $accion + '  ' + $destino)
  } else {
    if ($existe) {
      $rutaResp = Join-Path $carpetaRespaldo $destino
      New-Item -ItemType Directory -Force -Path (Split-Path $rutaResp) | Out-Null
      Copy-Item $rutaDestino $rutaResp -Force
    }
    New-Item -ItemType Directory -Force -Path (Split-Path $rutaDestino) | Out-Null
    Copy-Item $fuente.FullName $rutaDestino -Force
    Write-Host ('  ' + $accion + '  ' + $destino) -ForegroundColor Green
  }
  $copiados++
  if ($destino -like '*.sql' -and -not $existe) { $sqlNuevos += $fuente.Name }
}

foreach ($t in $temporales) { Remove-Item $t -Recurse -Force -ErrorAction SilentlyContinue }

Write-Host ''
Write-Host ('  ' + $iguales + ' archivo(s) ya estaban al dia.')
if ($ignorados.Count -gt 0) {
  Write-Host ('  Ignorados (nombre que no es del proyecto): ' + (($ignorados | Select-Object -Unique) -join ', ')) -ForegroundColor DarkYellow
}
if ($sqlNuevos.Count -gt 0) {
  Titulo 'SQL NUEVO: este script NO lo ejecuta. Pega cada archivo en el SQL Editor de Supabase, en este orden:'
  foreach ($s in ($sqlNuevos | Sort-Object)) { Write-Host ('  ' + $s) -ForegroundColor Yellow }
}

if ($SoloVer) {
  Titulo 'Simulacion terminada: no se cambio nada.'
  exit 0
}

if ($copiados -eq 0) {
  Titulo 'No hubo nada que actualizar.'
  exit 0
}

# Que la carpeta de respaldo no se suba a GitHub
$gitignore = Join-Path $raiz '.gitignore'
if ((Test-Path $gitignore) -and -not (Select-String -Path $gitignore -Pattern '^respaldo/?$' -Quiet)) {
  Add-Content -Path $gitignore -Value "`nrespaldo/"
}

# ---------------------------------------------------------------- probar y compilar
$todoBien = $true
if (-not $SinPruebas) {
  Titulo 'Pruebas (npm test)'
  & $npm test
  if ($LASTEXITCODE -ne 0) { $todoBien = $false }
}
Titulo 'Compilacion (npm run build)'
& $npm run build
if ($LASTEXITCODE -ne 0) { $todoBien = $false }

Write-Host ''
if ($todoBien) {
  Write-Host 'LISTO: archivos actualizados, pruebas y compilacion sin errores.' -ForegroundColor Green
} else {
  Write-Host 'REVISA: algo fallo (mira los mensajes de arriba).' -ForegroundColor Red
  Write-Host 'Para volver a la version anterior ejecuta:  .\actualizar.ps1 -Deshacer'
}
