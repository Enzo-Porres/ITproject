# Instalador del monitoreo de TECNICO IT. En PowerShell abierto como administrador:
#   irm https://enzo-porres.github.io/ITproject/monitoreo/instalar.ps1 | iex
# Baja el instalador completo y lo lee como UTF-8 para que los acentos se vean bien.
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$TIT_BASE = if ($env:TIT_BASE) { $env:TIT_BASE } else { 'https://enzo-porres.github.io/ITproject/monitoreo/' }
$TIT_TEXTO = [Text.Encoding]::UTF8.GetString((Invoke-WebRequest ($TIT_BASE + 'instalador.ps1') -UseBasicParsing).RawContentStream.ToArray())
& ([scriptblock]::Create($TIT_TEXTO.TrimStart([char]0xFEFF))) $TIT_BASE
