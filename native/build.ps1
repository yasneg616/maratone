$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$compiler = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
New-Item -ItemType Directory -Force out | Out-Null
if (!(Test-Path out/Swap.exe) -or (Get-Item out/Swap.exe).LastWriteTimeUtc -lt (Get-Item Swap.cs).LastWriteTimeUtc) {
    & $compiler /nologo /platform:x64 /target:winexe /optimize /out:out/Swap.exe Swap.cs
    if ($LASTEXITCODE) { exit $LASTEXITCODE }
}
if ((Test-Path out/MusicView.exe) -and (Test-Path out/WebView2Loader.dll) -and (Test-Path out/Microsoft.Web.WebView2.Core.dll)) {
    $built = (Get-Item out/MusicView.exe).LastWriteTimeUtc
    if ($built -ge (Get-Item MusicView.cs).LastWriteTimeUtc -and $built -ge (Get-Item build.ps1).LastWriteTimeUtc) { exit 0 }
}
if (!(Test-Path out/webview.zip)) {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    (New-Object Net.WebClient).DownloadFile('https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.4402.50/microsoft.web.webview2.1.0.4402.50.nupkg', (Join-Path $PSScriptRoot 'out/webview.zip'))
}
$zip = Join-Path $PSScriptRoot 'out/webview.zip'
$hash = [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash([IO.File]::ReadAllBytes($zip))).Replace('-','')
if ($hash -ne 'CE932A5FC2E49A050839434EEC3D31F8FF0B7CB8E2FFCC79CB541B256F4B1F2B') { throw 'WebView2 SDK hash mismatch' }
if (!(Test-Path out/sdk/lib/net462/Microsoft.Web.WebView2.Core.dll)) {
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::ExtractToDirectory($zip,(Join-Path $PSScriptRoot 'out/sdk'))
}
Copy-Item out/sdk/lib/net462/Microsoft.Web.WebView2.Core.dll out -Force
Copy-Item out/sdk/build/native/x64/WebView2Loader.dll out -Force
& $compiler /nologo /platform:x64 /target:exe /r:out/Microsoft.Web.WebView2.Core.dll /out:out/MusicView.exe MusicView.cs
if ($LASTEXITCODE) { exit $LASTEXITCODE }
