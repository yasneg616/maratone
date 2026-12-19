param([ValidateSet('read','previous','toggle','next')]$Action)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$manager = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime]
$properties = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties,Windows.Media.Control,ContentType=WindowsRuntime]
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
} | Select-Object -First 1
function Wait-MediaResult($Operation, $Type) {
    $asTask.MakeGenericMethod($Type).Invoke($null,@($Operation)).GetAwaiter().GetResult()
}
$service = Wait-MediaResult ($manager::RequestAsync()) $manager
$current = $service.GetCurrentSession()
if (!$current) { Write-Output 'null'; exit }
$accepted = switch ($Action) {
    previous { Wait-MediaResult ($current.TrySkipPreviousAsync()) ([bool]) }
    toggle { Wait-MediaResult ($current.TryTogglePlayPauseAsync()) ([bool]) }
    next { Wait-MediaResult ($current.TrySkipNextAsync()) ([bool]) }
    read { $true }
}
if (!$accepted) { throw 'Command unsupported' }
$data = Wait-MediaResult ($current.TryGetMediaPropertiesAsync()) $properties
@{source=$current.SourceAppUserModelId; title=$data.Title; artist=$data.Artist} | ConvertTo-Json -Compress
