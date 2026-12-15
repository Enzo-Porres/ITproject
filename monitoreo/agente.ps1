# Agente de monitoreo de TECNICO IT.
# Una tarea programada lo ejecuta cada minuto como SYSTEM con -Revisar: cada 15 minutos
# junta el estado del equipo (uso de CPU, RAM y discos, temperaturas, salud de los discos,
# bateria, antivirus, cortes de luz...) y lo manda a Firestore. En los minutos intermedios
# solo se fija si el duenio pidio un reporte desde la app y, si lo pidio, reporta en el momento.
# Es la unica orden que entiende: no permite controlar la PC.
#
#   agente.ps1           junta los datos y los envia
#   agente.ps1 -Revisar  reporta solo si toca (15 min) o si se pidio un reporte
#   agente.ps1 -Prueba   muestra los datos en pantalla sin enviarlos
param([switch]$Prueba, [switch]$Revisar)

$ErrorActionPreference = 'Stop'
$VERSION = '1.3'
$carpeta = if ($env:TIT_CARPETA) { $env:TIT_CARPETA } else { Join-Path $env:ProgramData 'TecnicoIT' }
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

function Intentar([scriptblock]$bloque, $siFalla = $null) {
  try { & $bloque } catch { $siFalla }
}
function Redondear($n, $dec = 1) { if ($null -eq $n) { $null } else { [math]::Round([double]$n, $dec) } }
function Gb($bytes) { Redondear ($bytes / 1GB) 1 }
function Epoca([datetime]$f) { [int64]($f.ToUniversalTime() - [datetime]'1970-01-01').TotalSeconds }
function Recortar($t, $max = 190) { if ($null -eq $t) { $null } else { $s = "$t".Trim(); if ($s.Length -gt $max) { $s.Substring(0, $max) } else { $s } } }

# ---------------------------------------------------------------- revisar si toca reportar
$marcaOk = Join-Path $carpeta 'ultimo-ok.txt'
if ($Revisar -and (Test-Path $marcaOk) -and ((Get-Date) - (Get-Item $marcaOk).LastWriteTime).TotalMinutes -lt 14.5) {
  # Todavia no toca. El pedido se guarda en solicitudes/{clave}: solo lo lee quien conoce la clave.
  $cfg = Get-Content (Join-Path $carpeta 'config.json') -Raw | ConvertFrom-Json
  $url = if ($cfg.url) { $cfg.url } else { 'https://firestore.googleapis.com/v1' }
  try {
    $r = Invoke-WebRequest "$url/projects/$($cfg.proyecto)/databases/(default)/documents/solicitudes/$($cfg.clave)?key=$($cfg.apiKey)" -UseBasicParsing -TimeoutSec 15
    $pedido = "$((($r.Content | ConvertFrom-Json).fields.pedido).integerValue)"
  } catch { exit 0 }  # 404: no hay ningun pedido
  $atendido = Join-Path $carpeta 'ultimo-pedido.txt'
  if (-not $pedido -or ((Test-Path $atendido) -and "$(Get-Content $atendido -Raw)".Trim() -eq $pedido)) { exit 0 }
  $pedido | Set-Content $atendido
}

# ---------------------------------------------------------------- datos
$os = Get-CimInstance Win32_OperatingSystem
$cs = Get-CimInstance Win32_ComputerSystem

# CPU: uso total medido en 3 segundos con GetSystemTimes (no depende de los contadores
# de rendimiento, que en algunas PC estan rotos y devuelven vacio).
Add-Type -Namespace TecnicoIT -Name Nativo -MemberDefinition @'
[DllImport("kernel32.dll")] public static extern bool GetSystemTimes(out long idle, out long kernel, out long user);

// Temperatura de la placa de video: la misma fuente que usa el Administrador de tareas
// (D3DKMT_ADAPTER_PERFDATA, Windows 10 2004 o posterior con un driver WDDM 2.5+).
[StructLayout(LayoutKind.Sequential)] public struct Enum2 { public uint Cantidad; public IntPtr Adaptadores; }
[StructLayout(LayoutKind.Sequential)] public struct Consulta { public uint Adaptador; public int Tipo; public IntPtr Datos; public uint Tamano; }
[DllImport("gdi32.dll")] static extern int D3DKMTEnumAdapters2(ref Enum2 e);
[DllImport("gdi32.dll")] static extern int D3DKMTQueryAdapterInfo(ref Consulta q);
public static int TemperaturaGpu() {
  var e = new Enum2();
  if (D3DKMTEnumAdapters2(ref e) != 0 || e.Cantidad == 0) return -1;
  e.Adaptadores = Marshal.AllocHGlobal(20 * (int)e.Cantidad);  // D3DKMT_ADAPTERINFO: 20 bytes
  IntPtr datos = Marshal.AllocHGlobal(64);                      // D3DKMT_ADAPTER_PERFDATA: 64 bytes
  int max = -1;
  try {
    if (D3DKMTEnumAdapters2(ref e) != 0) return -1;
    for (int i = 0; i < e.Cantidad; i++) {
      for (int k = 0; k < 64; k++) Marshal.WriteByte(datos, k, 0);
      var q = new Consulta { Adaptador = (uint)Marshal.ReadInt32(e.Adaptadores, i * 20), Tipo = 62, Datos = datos, Tamano = 64 };
      if (D3DKMTQueryAdapterInfo(ref q) == 0) max = Math.Max(max, Marshal.ReadInt32(datos, 56));  // decimas de grado
    }
  } finally { Marshal.FreeHGlobal(e.Adaptadores); Marshal.FreeHGlobal(datos); }
  return max;
}
'@
$i1 = 0L; $k1 = 0L; $u1 = 0L; $i2 = 0L; $k2 = 0L; $u2 = 0L
[void][TecnicoIT.Nativo]::GetSystemTimes([ref]$i1, [ref]$k1, [ref]$u1)
Start-Sleep -Seconds 3
[void][TecnicoIT.Nativo]::GetSystemTimes([ref]$i2, [ref]$k2, [ref]$u2)
$total = ($k2 - $k1) + ($u2 - $u1)  # el tiempo de kernel ya incluye el ocioso
$cpu = if ($total -gt 0) { Redondear ((1 - ($i2 - $i1) / $total) * 100) 0 } else { $null }

# GPU: uso como lo muestra el Administrador de tareas (el motor mas ocupado de cada placa).
$gpuUso = Intentar {
  $muestras = (Get-Counter '\GPU Engine(*)\Utilization Percentage' -ErrorAction Stop).CounterSamples
  $max = ($muestras | Group-Object { $_.InstanceName -replace '^pid_\d+_', '' -replace '_eng_\d+', '' } |
    ForEach-Object { ($_.Group | Measure-Object CookedValue -Sum).Sum } | Measure-Object -Maximum).Maximum
  if ($null -ne $max) { Redondear ([math]::Min(100, $max)) 0 } else { $null }
}
$gpuTemp = Intentar {
  $t = [TecnicoIT.Nativo]::TemperaturaGpu()
  if ($t -gt 0 -and $t -lt 1500) { Redondear ($t / 10) 0 } else { $null }
}

$ramTotal = [double]$os.TotalVisibleMemorySize * 1KB
$ramLibre = [double]$os.FreePhysicalMemory * 1KB
$ram = Redondear ((1 - $ramLibre / $ramTotal) * 100) 0

$discos = @(Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | Where-Object { $_.Size -gt 0 } | ForEach-Object {
  @{ u = $_.DeviceID; t = (Gb $_.Size); l = (Gb $_.FreeSpace) }
})

# Salud de los discos fisicos (SMART resumido por Windows).
$mapaSalud = @{ '0' = 'Healthy'; '1' = 'Warning'; '2' = 'Unhealthy'; '5' = 'Unknown' }
$mapaMedio = @{ '0' = ''; '3' = 'HDD'; '4' = 'SSD'; '5' = 'SCM' }
$mapaBus = @{ '1' = 'SCSI'; '3' = 'ATA'; '7' = 'USB'; '8' = 'RAID'; '11' = 'SATA'; '12' = 'SD'; '17' = 'NVMe' }
$fisicos = @(Intentar {
  Get-PhysicalDisk | ForEach-Object {
    $d = $_
    $r = Intentar { $d | Get-StorageReliabilityCounter }
    $salud = "$($d.HealthStatus)"; if ($mapaSalud.ContainsKey($salud)) { $salud = $mapaSalud[$salud] }
    $medio = "$($d.MediaType)"; if ($mapaMedio.ContainsKey($medio)) { $medio = $mapaMedio[$medio] }
    if ($medio -eq 'Unspecified') { $medio = '' }
    $bus = "$($d.BusType)"; if ($mapaBus.ContainsKey($bus)) { $bus = $mapaBus[$bus] }
    @{
      n = (Recortar $d.FriendlyName 80); tipo = $medio; bus = $bus; gb = (Gb $d.Size); salud = $salud
      temp = $(if ($r -and $r.Temperature -gt 0) { [int]$r.Temperature } else { $null })
      desgaste = $(if ($r -and $null -ne $r.Wear) { [int]$r.Wear } else { $null })
      horas = $(if ($r -and $r.PowerOnHours -gt 0) { [int]$r.PowerOnHours } else { $null })
    }
  }
} @())

# Temperatura del sistema por ACPI: en notebooks suele ser la del procesador; muchas placas
# de escritorio no la informan o dan un valor fijo; se descartan valores imposibles.
$temp = Intentar {
  $t = Get-CimInstance -Namespace root/wmi -ClassName MSAcpi_ThermalZoneTemperature |
    ForEach-Object { $_.CurrentTemperature / 10 - 273.15 } | Measure-Object -Maximum
  if ($t.Maximum -gt 15 -and $t.Maximum -lt 120) { Redondear $t.Maximum 0 } else { $null }
}

# Temperatura del procesador con LibreHardwareMonitor (lo copia el instalador, junto con
# el driver PawnIO). Sin driver el sensor existe pero da 0, y se descarta.
$cpuTemp = Intentar {
  $lib = Join-Path $carpeta 'lhm\LibreHardwareMonitorLib.dll'
  if (-not (Test-Path $lib)) { return $null }
  [void][Reflection.Assembly]::LoadFrom($lib)
  $pc = New-Object LibreHardwareMonitor.Hardware.Computer
  $pc.IsCpuEnabled = $true
  try {
    $pc.Open()
    $temps = @(foreach ($h in $pc.Hardware) { $h.Update(); $h.Sensors | Where-Object { "$($_.SensorType)" -eq 'Temperature' -and $_.Value -gt 0 -and $_.Value -lt 125 } })
  } finally { $pc.Close() }
  # Intel: CPU Package. AMD: Core (Tctl/Tdie). Si no, la mayor de los nucleos.
  $elegido = $null
  foreach ($patron in 'Package', 'Tctl|Tdie', 'Core Max') {
    $elegido = $temps | Where-Object { $_.Name -match $patron } | Select-Object -First 1
    if ($elegido) { break }
  }
  if (-not $elegido) { $elegido = $temps | Sort-Object Value -Descending | Select-Object -First 1 }
  if ($elegido) { Redondear $elegido.Value 0 } else { $null }
}

$bateria = Intentar {
  $b = Get-CimInstance Win32_Battery | Select-Object -First 1
  if (-not $b) { return $null }
  $diseno = Intentar { (Get-CimInstance -Namespace root/wmi -ClassName BatteryStaticData | Select-Object -First 1).DesignedCapacity }
  $llena = Intentar { (Get-CimInstance -Namespace root/wmi -ClassName BatteryFullChargedCapacity | Select-Object -First 1).FullChargedCapacity }
  @{
    carga = [int]$b.EstimatedChargeRemaining
    enchufada = ($b.BatteryStatus -eq 2 -or $b.BatteryStatus -ge 6)
    salud = $(if ($diseno -gt 0 -and $llena -gt 0) { [int][math]::Min(100, [math]::Round($llena / $diseno * 100)) } else { $null })
  }
}

# Antivirus segun el Centro de seguridad de Windows.
$antivirus = @(Intentar {
  Get-CimInstance -Namespace root/SecurityCenter2 -ClassName AntiVirusProduct | ForEach-Object {
    @{ n = (Recortar $_.displayName 80); activo = (($_.productState -band 0x1000) -ne 0); alDia = (($_.productState -band 0x10) -eq 0) }
  }
} @())

# Ultima actualizacion de Windows instalada (la fecha viene en formato de EE. UU.).
$parche = Intentar {
  $us = [Globalization.CultureInfo]::GetCultureInfo('en-US')
  $fechas = Get-CimInstance Win32_QuickFixEngineering | ForEach-Object {
    $f = [datetime]::MinValue
    if ([datetime]::TryParse("$($_.InstalledOn)", $us, [Globalization.DateTimeStyles]::None, [ref]$f)) { $f }
  }
  $ultima = $fechas | Sort-Object -Descending | Select-Object -First 1
  if ($ultima) { $ultima.ToString('yyyy-MM-dd') } else { $null }
}

function Contar($filtro, $max = 500) {
  @(Get-WinEvent -FilterHashtable $filtro -MaxEvents $max -ErrorAction SilentlyContinue).Count
}
# Kernel-Power 41: se apago sin cerrar Windows (corte de luz, fuente, cuelgue).
$cortes7d = Intentar { Contar @{ LogName = 'System'; ProviderName = 'Microsoft-Windows-Kernel-Power'; Id = 41; StartTime = (Get-Date).AddDays(-7) } }
# BugCheck 1001: pantallazo azul.
$pantallazos30d = Intentar { Contar @{ LogName = 'System'; ProviderName = 'Microsoft-Windows-WER-SystemErrorReporting'; Id = 1001; StartTime = (Get-Date).AddDays(-30) } }

$ip = Intentar {
  (Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway } | Select-Object -First 1).IPv4Address.IPAddress | Select-Object -First 1
}
$placa = Intentar { Get-CimInstance Win32_BaseBoard | Select-Object -First 1 }
$generico = 'O\.?E\.?M|System Product Name|To Be Filled|Default string|^System manufacturer'
$modelo = (@($cs.Manufacturer, $cs.Model) | Where-Object { $_ -and $_ -notmatch $generico }) -join ' '
if (-not $modelo -and $placa) { $modelo = "Placa $($placa.Manufacturer) $($placa.Product)" }

$estado = [ordered]@{
  version = $VERSION
  host = (Recortar $env:COMPUTERNAME)
  usuario = (Recortar $cs.UserName)
  so = (Recortar "$($os.Caption) ($($os.Version))")
  modelo = (Recortar $modelo)
  cpuNombre = (Recortar ((Get-CimInstance Win32_Processor | Select-Object -First 1).Name -replace '\s+', ' '))
  gpu = @(Intentar { Get-CimInstance Win32_VideoController | ForEach-Object { Recortar $_.Name 80 } | Select-Object -First 4 } @())
  ip = (Recortar $ip)
  encendido = (Epoca $os.LastBootUpTime)
  cpu = $cpu; ram = $ram; ramTotal = (Gb $ramTotal); temp = $temp; cpuTemp = $cpuTemp; gpuUso = $gpuUso; gpuTemp = $gpuTemp
  discos = $discos; fisicos = $fisicos; bateria = $bateria; antivirus = $antivirus
  parche = $parche; cortes7d = $cortes7d; pantallazos30d = $pantallazos30d
}
$usoDisco = ($discos | ForEach-Object { if ($_.t -gt 0) { (1 - $_.l / $_.t) * 100 } } | Measure-Object -Maximum).Maximum
$muestra = [ordered]@{ t = (Epoca (Get-Date)); c = $cpu; r = $ram; d = (Redondear $usoDisco 0); k = $temp; p = $cpuTemp; g = $gpuUso; v = $gpuTemp }

if ($Prueba) { $estado; ''; $muestra; return }

# ---------------------------------------------------------------- envio a Firestore
function Valor($v) {
  if ($null -eq $v) { return @{ nullValue = $null } }
  if ($v -is [bool]) { return @{ booleanValue = $v } }
  if ($v -is [int] -or $v -is [int64] -or $v -is [uint32] -or $v -is [uint64]) { return @{ integerValue = "$v" } }
  if ($v -is [double] -or $v -is [single] -or $v -is [decimal]) { return @{ doubleValue = [double]$v } }
  if ($v -is [string]) { return @{ stringValue = $v } }
  if ($v -is [Collections.IDictionary]) { return @{ mapValue = @{ fields = (Campos $v) } } }
  if ($v -is [Collections.IEnumerable]) { return @{ arrayValue = @{ values = @($v | ForEach-Object { Valor $_ }) } } }
  return @{ stringValue = "$v" }
}
function Campos($mapa) { $f = @{}; foreach ($k in $mapa.Keys) { $f[$k] = Valor $mapa[$k] }; $f }

$cfg = Get-Content (Join-Path $carpeta 'config.json') -Raw | ConvertFrom-Json
$base = "projects/$($cfg.proyecto)/databases/(default)/documents"
$doc = "$base/monitoreo/$($cfg.codigo)"
$dia = (Get-Date).ToUniversalTime().ToString('yyyy-MM-dd')
$estado.clave = $cfg.clave
$cuerpo = @{
  writes = @(
    @{ update = @{ name = $doc; fields = (Campos $estado) }
       updateTransforms = @(@{ fieldPath = 'visto'; setToServerValue = 'REQUEST_TIME' }) },
    @{ update = @{ name = "$doc/dias/$dia"; fields = @{ clave = (Valor $cfg.clave) } }
       updateMask = @{ fieldPaths = @('clave') }
       updateTransforms = @(@{ fieldPath = 'm'; appendMissingElements = @{ values = @(Valor $muestra) } }) }
  )
} | ConvertTo-Json -Depth 30 -Compress

$url = if ($cfg.url) { $cfg.url } else { 'https://firestore.googleapis.com/v1' }
$registro = Join-Path $carpeta 'ultimo.txt'
try {
  $bytes = [Text.Encoding]::UTF8.GetBytes($cuerpo)
  Invoke-RestMethod -Method Post -Uri "$url/$($base):commit?key=$($cfg.apiKey)" -ContentType 'application/json; charset=utf-8' -Body $bytes -UseBasicParsing -TimeoutSec 30 | Out-Null
  "$(Get-Date -Format s) OK" | Set-Content $registro
  "$(Get-Date -Format s)" | Set-Content $marcaOk
  exit 0
} catch {
  $detalle = $_.Exception.Message
  if ($_.Exception.Response) { $detalle = "HTTP $([int]$_.Exception.Response.StatusCode) $detalle" }
  "$(Get-Date -Format s) ERROR $detalle" | Set-Content $registro
  Write-Output "ERROR $detalle"
  exit 1
}
