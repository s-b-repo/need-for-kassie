@echo off
rem Starts Need for Kassie on Windows: double-click this file. Options: run.bat --help
rem Finds Node.js 20+ (preferring bundled .\.node, bootstrapping portable Node.js 24 LTS if missing).
setlocal EnableExtensions
cd /d "%~dp0"

set "NODE_FOUND="
call :try_node "%~dp0.node\node.exe"
if not defined NODE_FOUND if defined LOCALAPPDATA call :try_node "%LOCALAPPDATA%\Need for Kassie\.node\node.exe"
if not defined NODE_FOUND (
  for /f "delims=" %%N in ('where node 2^>nul') do (
    if not defined NODE_FOUND call :try_node "%%N"
  )
)
if not defined NODE_FOUND if defined ProgramFiles call :try_node "%ProgramFiles%\nodejs\node.exe"
if not defined NODE_FOUND if defined LOCALAPPDATA call :try_node "%LOCALAPPDATA%\Programs\nodejs\node.exe"

if not defined NODE_FOUND (
  set "NFK_OFFLINE="
  if /i "%KASSIE_OFFLINE%"=="1" set "NFK_OFFLINE=1"
  if /i "%KASSIE_OFFLINE%"=="true" set "NFK_OFFLINE=1"
  if /i "%KASSIE_OFFLINE%"=="yes" set "NFK_OFFLINE=1"
  if /i "%KASSIE_OFFLINE%"=="on" set "NFK_OFFLINE=1"
  for %%A in (%*) do (
    if /i "%%~A"=="--offline" set "NFK_OFFLINE=1"
  )
  if not defined NFK_OFFLINE (
    call :bootstrap_node
    call :try_node "%~dp0.node\node.exe"
    if not defined NODE_FOUND if defined LOCALAPPDATA call :try_node "%LOCALAPPDATA%\Need for Kassie\.node\node.exe"
  )
)

if not defined NODE_FOUND (
  echo Need for Kassie needs Node.js 24 or newer. Get it from https://nodejs.org/ and start again.
  pause
  exit /b 1
)

node launch.mjs %*
if errorlevel 1 (
  pause
  exit /b 1
)
exit /b 0

:try_node
if not exist "%~1" exit /b 1
set "NFK_VER="
for /f "tokens=1 delims=v." %%V in ('""%~1" -v" 2^>nul') do set "NFK_VER=%%V"
if not defined NFK_VER exit /b 1
set "NFK_MAJ=0"
set /a "NFK_MAJ=NFK_VER" 2>nul
if %NFK_MAJ% LSS 20 exit /b 1
set "PATH=%~dp1;%PATH%"
set "NODE_FOUND=1"
exit /b 0

:bootstrap_node
set "NFK_NODE_TARGET=%~dp0.node"
echo Node.js 20+ not found. Downloading portable Node.js 24 LTS into .node (no admin required)...
powershell -NoProfile -ExecutionPolicy Bypass -Command "& { $ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; try { [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12 -bor [Net.SecurityProtocolType]::Tls13 } catch { [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12 }; $base=if($env:NFK_NODE_DIST_URL){$env:NFK_NODE_DIST_URL.TrimEnd('/')}else{'https://nodejs.org/dist/latest-v24.x'}; $lb=$null; if($env:NFK_NODE_DIST_URL -and $env:NFK_NODE_DIST_URL -match '^(http://127\.0\.0\.1:(\d{1,5}))(?:/|$)'){ $lp=[int]$Matches[2]; if($lp -ge 1 -and $lp -le 65535){ $lb=$Matches[1] } }; function OkUrl([string]$u){ if(-not $u -or $u -match '[\s\\\x00-\x1f\x7f]' -or $u -match '(^|/)\.\.(/|$)'){ throw 'Disallowed URL' }; $uri=$null; if(-not [Uri]::TryCreate($u,[UriKind]::Absolute,[ref]$uri) -or $uri.UserInfo){ throw 'Disallowed URL' }; if($u.StartsWith('https://nodejs.org/dist/',[StringComparison]::Ordinal)){ return }; if($lb -and $u.StartsWith($lb+'/',[StringComparison]::Ordinal)){ return }; throw 'Refusing non-HTTPS or non-allowlisted URL' }; $arch=if($env:PROCESSOR_ARCHITECTURE -eq 'ARM64' -or $env:PROCESSOR_ARCHITEW6432 -eq 'ARM64'){'arm64'}else{'x64'}; $work=Join-Path ([IO.Path]::GetTempPath()) ('nfk-node-'+[Guid]::NewGuid().ToString('N')); New-Item -ItemType Directory -Path $work -Force | Out-Null; try { $sums=Join-Path $work 'SHASUMS256.txt'; $sUrl='{0}/SHASUMS256.txt' -f $base; OkUrl $sUrl; $p=@{Uri=$sUrl;OutFile=$sums;TimeoutSec=30;Headers=@{'User-Agent'='need-for-kassie-launcher'}}; if($PSVersionTable.PSVersion.Major -lt 6){$p['UseBasicParsing']=$true}; Invoke-WebRequest @p; $sha=$null; $file=$null; $pat='^\s*([0-9a-fA-F]{64})\s+\*?(node-v24\.[0-9]+\.[0-9]+-win-{0}\.zip)\s*$' -f $arch; foreach($l in Get-Content -LiteralPath $sums){ if($l -match $pat){ $sha=$Matches[1].ToLowerInvariant(); $file=$Matches[2]; break } }; if(-not $file){ throw 'Node 24 zip not found' }; $zip=Join-Path $work $file; $zUrl='{0}/{1}' -f $base,$file; OkUrl $zUrl; $p['Uri']=$zUrl; $p['OutFile']=$zip; Invoke-WebRequest @p; $act=(Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant(); if($act -ne $sha){ throw 'SHA-256 mismatch' }; $ext=Join-Path $work 'ext'; New-Item -ItemType Directory -Path $ext -Force | Out-Null; Add-Type -AssemblyName System.IO.Compression.FileSystem; $fExt=[IO.Path]::GetFullPath($ext)+[IO.Path]::DirectorySeparatorChar; $zf=[IO.Compression.ZipFile]::OpenRead($zip); try { foreach($e in $zf.Entries){ $n=$e.FullName; if(-not $n -or $n.StartsWith('/') -or $n.StartsWith('\') -or $n -match '^[A-Za-z]:' -or $n.Replace('\','/') -match '(^|/)\.\.(/|$)' -or ((($e.ExternalAttributes -shr 16) -band 0xF000) -eq 0xA000)){ throw 'Unsafe zip entry' }; if(-not [IO.Path]::GetFullPath((Join-Path $fExt $n)).StartsWith($fExt,[StringComparison]::OrdinalIgnoreCase)){ throw 'Zip-slip rejected' } } } finally { $zf.Dispose() }; Expand-Archive -LiteralPath $zip -DestinationPath $ext -Force; $src=Get-ChildItem -LiteralPath $ext -Directory | Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'node.exe') } | Select-Object -First 1; if(-not $src){ throw 'node.exe missing' }; $dest=$env:NFK_NODE_TARGET; try { if(Test-Path -LiteralPath $dest){ Remove-Item -LiteralPath $dest -Recurse -Force }; Move-Item -LiteralPath $src.FullName -Destination $dest -Force } catch { $dest=Join-Path $env:LOCALAPPDATA 'Need for Kassie\.node'; New-Item -ItemType Directory -Path (Split-Path -Parent $dest) -Force | Out-Null; if(Test-Path -LiteralPath $dest){ Remove-Item -LiteralPath $dest -Recurse -Force }; Move-Item -LiteralPath $src.FullName -Destination $dest -Force }; Get-ChildItem -LiteralPath $dest -Recurse -File -ErrorAction SilentlyContinue | Unblock-File -ErrorAction SilentlyContinue } finally { if(Test-Path -LiteralPath $work){ Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue } } }"
exit /b %errorlevel%
