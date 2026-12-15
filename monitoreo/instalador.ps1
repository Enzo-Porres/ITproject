# Instalador del agente de monitoreo de TÉCNICO IT. Lo ejecuta instalar.ps1.
# Copia el agente a C:\ProgramData\TecnicoIT (con LibreHardwareMonitor y el driver PawnIO
# para la temperatura del procesador) y crea una tarea programada que lo corre
# cada 15 minutos y al encender la PC. También sirve para actualizarlo o quitarlo.
param([string]$base = 'https://enzo-porres.github.io/ITproject/monitoreo/')

$ErrorActionPreference = 'Stop'
$carpeta = Join-Path $env:ProgramData 'TecnicoIT'
$agente = Join-Path $carpeta 'agente.ps1'
$config = Join-Path $carpeta 'config.json'
$tarea = 'TECNICO IT Monitoreo'
$proyecto = 'tecnico-it'
$apiKey = 'AIzaSyDwCl06rLR-ngj6qWI9kGFOMRAYYJn0JZI'

# Temperatura del procesador: Windows no la da sin un driver. Se usa LibreHardwareMonitor
# (código abierto) con su driver firmado PawnIO. Versiones fijas, verificadas por SHA-256.
$lhmUrl = 'https://github.com/LibreHardwareMonitor/LibreHardwareMonitor/releases/download/v0.9.6/LibreHardwareMonitor.zip'
$lhmSha = '086D9F1B5A99E643EDC2CFAAAC16051685B551E4C5AC0B32A57C58C0E529C001'
$pawnUrl = 'https://github.com/namazso/PawnIO.Setup/releases/download/2.2.0/PawnIO_setup.exe'
$pawnSha = '1F519A22E47187F70A1379A48CA604981C4FCF694F4E65B734AAA74A9FBA3032'
$pawnClave = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\PawnIO'

function Decir($texto, $color = 'Gray') { Write-Host $texto -ForegroundColor $color }
function Bajar($url, $sha, $destino) {
  Invoke-WebRequest $url -OutFile $destino -UseBasicParsing
  if ((Get-FileHash $destino -Algorithm SHA256).Hash -ne $sha) { Remove-Item $destino -Force; throw "el archivo descargado de $url no es el esperado" }
}
function InstalarSensorCpu {
  $tmp = Join-Path $env:TEMP "TecnicoIT-$(Get-Random)"
  New-Item -ItemType Directory -Path $tmp -Force | Out-Null
  try {
    $propio = $false
    if (-not (Test-Path $pawnClave)) {
      Decir 'Instalando el driver PawnIO…'
      $setup = Join-Path $tmp 'PawnIO_setup.exe'
      Bajar $pawnUrl $pawnSha $setup
      if ((Get-AuthenticodeSignature $setup).Status -ne 'Valid') { throw 'la firma de PawnIO no es válida' }
      $p = Start-Process $setup -ArgumentList '-install', '-silent' -Wait -PassThru
      if ($p.ExitCode -ne 0 -or -not (Test-Path $pawnClave)) { throw "PawnIO terminó con el código $($p.ExitCode)" }
      $propio = $true
    }
    Decir 'Copiando LibreHardwareMonitor…'
    $zip = Join-Path $tmp 'lhm.zip'
    Bajar $lhmUrl $lhmSha $zip
    Expand-Archive $zip -DestinationPath (Join-Path $tmp 'lhm') -Force
    $lib = Join-Path $carpeta 'lhm'
    if (Test-Path $lib) { Remove-Item $lib -Recurse -Force }
    New-Item -ItemType Directory -Path $lib -Force | Out-Null
    Copy-Item (Join-Path $tmp 'lhm\*.dll') $lib
    return $propio
  } finally { Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue }
}
function Quitar {
  Unregister-ScheduledTask -TaskName $tarea -Confirm:$false -ErrorAction SilentlyContinue
  # PawnIO se desinstala solo si lo instaló este agente: otro programa puede estar usándolo.
  $cfg = if (Test-Path $config) { Get-Content $config -Raw | ConvertFrom-Json }
  if ($cfg.pawnio -eq 'propio' -and (Test-Path $pawnClave)) {
    $quitar = (Get-ItemProperty $pawnClave).QuietUninstallString
    if ($quitar) { Start-Process cmd.exe -ArgumentList '/c', $quitar -Wait -WindowStyle Hidden }
  }
  if (Test-Path $carpeta) { Remove-Item $carpeta -Recurse -Force }
  Decir 'Listo: el monitoreo se quitó de esta PC.' Green
}

Write-Host ''
Decir '=== Monitoreo de TÉCNICO IT ===' Cyan
$yo = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
if (-not $yo.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  Decir 'Hace falta abrir PowerShell como administrador: clic derecho en Inicio > Terminal (Administrador) o Windows PowerShell (Administrador).' Red
  return
}

$codigo = $env:TIT_CODIGO
$clave = $env:TIT_CLAVE
if ($env:TIT_QUITAR) { Quitar; return }
if (-not $codigo -and (Test-Path $config)) {
  $actual = Get-Content $config -Raw | ConvertFrom-Json
  Decir "Esta PC ya tiene el monitoreo instalado, con el código $($actual.codigo)."
  $op = Read-Host 'Escribí A para actualizarlo, C para cambiar código y clave, Q para quitarlo, o solo Enter para salir'
  switch ("$op".Trim().ToUpper()) {
    'A' { $codigo = $actual.codigo; $clave = $actual.clave }
    'C' { }
    'Q' { Quitar; return }
    default { Decir 'No se cambió nada.'; return }
  }
}

$valido = '^[2-9A-HJKMNP-Z]+$'
if (-not $codigo) { $codigo = Read-Host 'Código del equipo (el de su etiqueta QR, 6 caracteres)' }
$codigo = ("$codigo".ToUpper() -replace '^.*#', '' -replace '^TIT-?', '' -replace '[^0-9A-Z]', '')
if ($codigo.Length -ne 6 -or $codigo -notmatch $valido) { Decir "El código «$codigo» no es válido. Tiene 6 caracteres, como en la etiqueta." Red; return }
if (-not $clave) { $clave = Read-Host 'Clave de monitoreo (la muestra la app, 16 caracteres)' }
$clave = ("$clave".ToUpper() -replace '[^0-9A-Z]', '')
if ($clave.Length -ne 16 -or $clave -notmatch $valido) { Decir 'La clave no es válida. Tiene 16 caracteres; copiala de la app de monitoreo.' Red; return }

Decir "Instalando para el equipo $codigo…"
New-Item -ItemType Directory -Path $carpeta -Force | Out-Null
# Solo SYSTEM y los administradores pueden leer la carpeta: ahí está la clave.
icacls $carpeta /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' | Out-Null
$bytes = (Invoke-WebRequest ($base + 'agente.ps1') -UseBasicParsing).RawContentStream.ToArray()
[IO.File]::WriteAllBytes($agente, $bytes)
$pawnio = if ((Test-Path $config) -and (Get-Content $config -Raw | ConvertFrom-Json).pawnio -eq 'propio') { 'propio' } else { '' }
try {
  if (InstalarSensorCpu) { $pawnio = 'propio' }
} catch {
  Decir "No se pudo instalar la temperatura del procesador ($($_.Exception.Message)). El resto del monitoreo funciona igual." Yellow
}
@{ codigo = $codigo; clave = $clave; proyecto = $proyecto; apiKey = $apiKey; pawnio = $pawnio } | ConvertTo-Json | Set-Content $config -Encoding ASCII

Decir 'Enviando el primer reporte (tarda unos segundos)…'
$salida = & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $agente 2>&1 | Out-String
if ($LASTEXITCODE -ne 0) {
  if ($salida -match 'HTTP 403') { Decir 'La clave no corresponde a ese código, o el monitoreo de ese equipo no está activado. Revisalo en la app y volvé a intentar.' Red }
  else { Decir "No se pudo enviar el reporte. ¿Hay internet? Detalle: $($salida.Trim())" Red }
  Decir 'No se creó la tarea programada.' Red
  return
}

$accion = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$agente`" -Revisar"
# Cada minuto: el agente reporta cada 15 minutos o cuando se pide un reporte desde la app.
$cada = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 1)
$alEncender = New-ScheduledTaskTrigger -AtStartup
$alEncender.Delay = 'PT2M'
$quien = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
$ajustes = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
  -ExecutionTimeLimit (New-TimeSpan -Minutes 5) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName $tarea -Action $accion -Trigger $cada, $alEncender -Principal $quien -Settings $ajustes `
  -Description 'Envía el estado del equipo a TÉCNICO IT cada 15 minutos, o al momento si se pide desde la app. No permite controlar la PC.' -Force | Out-Null

Write-Host ''
Decir "Listo: el equipo $codigo ya aparece en la app de monitoreo y se actualiza cada 15 minutos." Green
