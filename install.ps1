# Instant installer & updater for Need for Kassie (Windows PowerShell 5.1 & 7+).
#   irm https://raw.githubusercontent.com/s-b-repo/need-for-kassie/main/install.ps1 | iex
# Optional env vars: $env:NFK_DIR, $env:NFK_VERSION, $env:NFK_NO_LAUNCH, $env:NFK_PORTABLE, $env:NFK_ALLOW_UNVERIFIED

& {
  $ErrorActionPreference = 'Stop'
  $ProgressPreference = 'SilentlyContinue'

  try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 -bor [Net.SecurityProtocolType]::Tls13
  } catch {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  }

  function Test-Truthy([string]$Value) {
    return $Value -match '^(1|true|yes|on)$'
  }

  $Repo = if ($env:NFK_REPO) { $env:NFK_REPO } else { 's-b-repo/need-for-kassie' }
  $ApiBase = if ($env:NFK_API_BASE) { $env:NFK_API_BASE.TrimEnd('/') } else { "https://api.github.com/repos/$Repo" }
  $NodeDistUrl = if ($env:NFK_NODE_DIST_URL) { $env:NFK_NODE_DIST_URL.TrimEnd('/') } else { 'https://nodejs.org/dist/latest-v24.x' }
  $DefaultBase = if ($env:LOCALAPPDATA) { $env:LOCALAPPDATA } else { Join-Path $HOME 'AppData\Local' }
  $InstallDir = if ($env:NFK_DIR) { $env:NFK_DIR } else { Join-Path $DefaultBase 'Need for Kassie' }
  $ReqVersion = if ($env:NFK_VERSION) { $env:NFK_VERSION.Trim() } else { '' }
  if ($ReqVersion -and -not $ReqVersion.StartsWith('v')) {
    $ReqVersion = "v$ReqVersion"
  }
  if ($ReqVersion -and ($ReqVersion -notmatch '^[A-Za-z0-9._-]+$' -or $ReqVersion -like '*..*')) {
    throw "Invalid release version tag: $ReqVersion"
  }
  $NoLaunch = Test-Truthy $env:NFK_NO_LAUNCH
  $ForcePortable = Test-Truthy $env:NFK_PORTABLE
  $DryRun = Test-Truthy $env:NFK_DRY_RUN
  $AllowUnverified = Test-Truthy $env:NFK_ALLOW_UNVERIFIED

  function Get-LoopbackOrigin([string]$Raw) {
    if (-not $Raw) { return $null }
    if ($Raw -match '^(http://127\.0\.0\.1:(\d{1,5}))(?:/|$)') {
      $p = [int]$Matches[2]
      if ($p -ge 1 -and $p -le 65535) { return $Matches[1] }
    }
    return $null
  }

  $LoopbackApiOrigin = Get-LoopbackOrigin $env:NFK_API_BASE
  $LoopbackNodeOrigin = Get-LoopbackOrigin $env:NFK_NODE_DIST_URL

  function Assert-AllowedUrl([string]$Url) {
    if (-not $Url -or $Url -match '[\s\\\x00-\x1f\x7f]') {
      throw "Refusing malformed or disallowed URL: $Url"
    }
    $parsed = $null
    if (-not [Uri]::TryCreate($Url, [UriKind]::Absolute, [ref]$parsed)) {
      throw "Refusing invalid URL: $Url"
    }
    if ($parsed.UserInfo) {
      throw "Refusing URL with embedded credentials: $Url"
    }
    $pathOnly = $parsed.AbsolutePath
    if ($pathOnly -match '(^|/)\.\.(/|$)') {
      throw "Refusing URL with path traversal: $Url"
    }
    if ($parsed.Scheme -eq 'https') {
      if (
        $Url.StartsWith('https://api.github.com/repos/s-b-repo/need-for-kassie/', [StringComparison]::Ordinal) -or
        $Url.StartsWith('https://github.com/s-b-repo/need-for-kassie/releases/download/', [StringComparison]::Ordinal) -or
        $Url.StartsWith('https://objects.githubusercontent.com/', [StringComparison]::Ordinal) -or
        $Url.StartsWith('https://nodejs.org/dist/', [StringComparison]::Ordinal)
      ) {
        return
      }
    } elseif ($parsed.Scheme -eq 'http') {
      if ($LoopbackApiOrigin -and $Url.StartsWith("$LoopbackApiOrigin/", [StringComparison]::Ordinal)) {
        return
      }
      if ($LoopbackNodeOrigin -and $Url.StartsWith("$LoopbackNodeOrigin/", [StringComparison]::Ordinal)) {
        return
      }
    }
    throw "Refusing non-HTTPS or non-allowlisted download URL: $Url"
  }

  $ApiHeaders = @{
    'User-Agent' = 'need-for-kassie-installer'
    'Accept'     = 'application/vnd.github+json'
  }
  $RawHeaders = @{
    'User-Agent' = 'need-for-kassie-installer'
  }

  function Invoke-WithRetry([scriptblock]$Action, [int]$Attempts = 3) {
    $lastErr = $null
    for ($i = 1; $i -le $Attempts; $i++) {
      try {
        return (& $Action)
      } catch {
        $lastErr = $_
        if ($i -lt $Attempts) {
          Start-Sleep -Seconds $i
        }
      }
    }
    throw $lastErr
  }

  function Invoke-Download([string]$Uri, [string]$OutFile) {
    Assert-AllowedUrl $Uri
    $params = @{
      Uri        = $Uri
      OutFile    = $OutFile
      Headers    = $RawHeaders
      TimeoutSec = 30
    }
    if ($PSVersionTable.PSVersion.Major -lt 6) {
      $params['UseBasicParsing'] = $true
    }
    Invoke-WithRetry { Invoke-WebRequest @params | Out-Null }
  }

  function Assert-SafeZipArchive([string]$ZipPath, [string]$DestDir) {
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $fullDest = [IO.Path]::GetFullPath($DestDir)
    if (-not $fullDest.EndsWith([IO.Path]::DirectorySeparatorChar)) {
      $fullDest += [IO.Path]::DirectorySeparatorChar
    }
    $zip = [IO.Compression.ZipFile]::OpenRead($ZipPath)
    try {
      if ($zip.Entries.Count -eq 0) {
        throw "Refusing empty archive: $ZipPath"
      }
      foreach ($entry in $zip.Entries) {
        $name = $entry.FullName
        if (-not $name -or $name.StartsWith('/') -or $name.StartsWith('\') -or $name -match '^[A-Za-z]:' -or $name -match '[\x00-\x1f\x7f]') {
          throw "Refusing unsafe archive entry path: $name"
        }
        $norm = $name.Replace('\', '/')
        if ($norm -match '(^|/)\.\.(/|$)') {
          throw "Refusing zip-slip archive entry: $name"
        }
        $unixMode = (($entry.ExternalAttributes -shr 16) -band 0xF000)
        if ($unixMode -eq 0xA000) {
          throw "Refusing archive symlink entry on Windows: $name"
        }
        $resolved = [IO.Path]::GetFullPath((Join-Path $fullDest $name))
        if (-not $resolved.StartsWith($fullDest, [StringComparison]::OrdinalIgnoreCase)) {
          throw "Refusing archive entry escaping target directory: $name"
        }
      }
    } finally {
      $zip.Dispose()
    }
  }

  function Get-NodeMajor([string]$NodeExe) {
    if (-not $NodeExe -or -not (Test-Path -LiteralPath $NodeExe -PathType Leaf)) {
      return 0
    }
    try {
      $ver = (& $NodeExe -v 2>$null)
      if ($ver -match '^v(\d+)\.') {
        return [int]$Matches[1]
      }
    } catch {
      return 0
    }
    return 0
  }

  function Find-UsableNode([string]$TargetDir) {
    $candidates = @()
    $candidates += Join-Path $TargetDir '.node\node.exe'
    $candidates += Join-Path $DefaultBase 'Need for Kassie\.node\node.exe'
    $cmd = Get-Command node -ErrorAction SilentlyContinue
    if ($cmd -and $cmd.Source) {
      $candidates += $cmd.Source
    }
    if ($env:ProgramFiles) {
      $candidates += Join-Path $env:ProgramFiles 'nodejs\node.exe'
    }
    if ($env:LOCALAPPDATA) {
      $candidates += Join-Path $env:LOCALAPPDATA 'Programs\nodejs\node.exe'
    }
    foreach ($cand in $candidates) {
      if ((Get-NodeMajor $cand) -ge 20) {
        return $cand
      }
    }
    return $null
  }

  function Write-IconFromPng([string]$PngPath, [string]$IcoPath) {
    if (-not (Test-Path -LiteralPath $PngPath -PathType Leaf)) {
      return $false
    }
    try {
      $png = [IO.File]::ReadAllBytes($PngPath)
      $len = [BitConverter]::GetBytes([uint32]$png.Length)
      $header = [byte[]](
        0, 0, 1, 0, 1, 0,
        0, 0, 0, 0, 1, 0, 32, 0,
        $len[0], $len[1], $len[2], $len[3],
        22, 0, 0, 0
      )
      $out = New-Object byte[] ($header.Length + $png.Length)
      [Buffer]::BlockCopy($header, 0, $out, 0, $header.Length)
      [Buffer]::BlockCopy($png, 0, $out, $header.Length, $png.Length)
      [IO.File]::WriteAllBytes($IcoPath, $out)
      return $true
    } catch {
      return $false
    }
  }

  $ReleaseUrl = if ($ReqVersion) { "$ApiBase/releases/tags/$ReqVersion" } else { "$ApiBase/releases/latest" }
  Assert-AllowedUrl $ReleaseUrl
  Write-Host "Checking Need for Kassie release ($(if ($ReqVersion) { $ReqVersion } else { 'latest' }))..."
  $irmParams = @{
    Uri        = $ReleaseUrl
    Headers    = $ApiHeaders
    TimeoutSec = 30
  }
  if ($PSVersionTable.PSVersion.Major -lt 6) {
    $irmParams['UseBasicParsing'] = $true
  }
  $Release = Invoke-WithRetry { Invoke-RestMethod @irmParams }
  $TagName = if ($Release.tag_name) { [string]$Release.tag_name } else { 'latest' }
  $Assets = @($Release.assets)

  $PreferredSuffix = if ($ForcePortable) { 'portable-all-os.zip' } else { 'win-x64.zip' }
  $Asset = $Assets | Where-Object { $_.name -like "*$PreferredSuffix" } | Select-Object -First 1
  if (-not $Asset -and $PreferredSuffix -ne 'portable-all-os.zip') {
    $Asset = $Assets | Where-Object { $_.name -like '*portable-all-os.zip' } | Select-Object -First 1
  }
  if (-not $Asset) {
    throw "No compatible Windows or portable zip asset found in release $TagName."
  }
  if ($Asset.name -match '[/\\]' -or $Asset.name -like '*..*') {
    throw "Invalid release asset filename: $($Asset.name)"
  }
  Assert-AllowedUrl ([string]$Asset.browser_download_url)

  $ExistingNode = Find-UsableNode $InstallDir
  if ($DryRun) {
    Write-Output "release=$TagName"
    Write-Output "asset=$($Asset.name)"
    Write-Output "url=$($Asset.browser_download_url)"
    Write-Output "install_dir=$InstallDir"
    Write-Output "node=$(if ($ExistingNode) { $ExistingNode } else { 'bootstrap-v24' })"
    return
  }

  $WorkDir = Join-Path ([IO.Path]::GetTempPath()) ("nfk-install-" + [Guid]::NewGuid().ToString('N'))
  $SavedMap = $null
  New-Item -ItemType Directory -Path $WorkDir -Force | Out-Null

  try {
    $ArchivePath = Join-Path $WorkDir $Asset.name
    Write-Host "Downloading $($Asset.name) ($TagName)..."
    Invoke-Download -Uri $Asset.browser_download_url -OutFile $ArchivePath

    # Fail-closed SHA-256 verification against SHA256SUMS*.txt on the release.
    $SumAssets = @($Assets | Where-Object { $_.name -like 'SHA256SUMS*.txt' })
    $ExpectedSha = $null
    if ($SumAssets.Count -gt 0) {
      foreach ($sa in $SumAssets) {
        $sumFile = Join-Path $WorkDir $sa.name
        try {
          Invoke-Download -Uri $sa.browser_download_url -OutFile $sumFile
          foreach ($line in (Get-Content -LiteralPath $sumFile)) {
            if ($line -match '^\s*([0-9a-fA-F]{64})\s+\*?(?:\./)?(.+?)\s*$') {
              if ($Matches[2] -eq $Asset.name) {
                $ExpectedSha = $Matches[1].ToLowerInvariant()
                break
              }
            }
          }
        } catch {
          continue
        }
        if ($ExpectedSha) { break }
      }
    }

    if ($ExpectedSha) {
      $ActualSha = (Get-FileHash -LiteralPath $ArchivePath -Algorithm SHA256).Hash.ToLowerInvariant()
      if ($ActualSha -ne $ExpectedSha) {
        throw "SHA-256 checksum mismatch for $($Asset.name) (expected $ExpectedSha, got $ActualSha)."
      }
      Write-Host "Verified SHA-256 checksum for $($Asset.name)."
    } elseif ($AllowUnverified) {
      Write-Warning "No SHA-256 checksum found for $($Asset.name); continuing because NFK_ALLOW_UNVERIFIED=1 is set."
    } else {
      throw "SHA-256 verification failed: no checksum found for $($Asset.name) in release SHA256SUMS*.txt. Refusing unverified download (set `$env:NFK_ALLOW_UNVERIFIED=1 to override)."
    }

    $ExtractDir = Join-Path $WorkDir 'extract'
    New-Item -ItemType Directory -Path $ExtractDir -Force | Out-Null
    Assert-SafeZipArchive -ZipPath $ArchivePath -DestDir $ExtractDir
    Write-Host "Extracting $($Asset.name)..."
    Expand-Archive -LiteralPath $ArchivePath -DestinationPath $ExtractDir -Force

    $SrcDir = $null
    if ((Test-Path -LiteralPath (Join-Path $ExtractDir 'launch.mjs')) -or (Test-Path -LiteralPath (Join-Path $ExtractDir 'run.bat'))) {
      $SrcDir = $ExtractDir
    } else {
      foreach ($sub in (Get-ChildItem -LiteralPath $ExtractDir -Directory)) {
        if ((Test-Path -LiteralPath (Join-Path $sub.FullName 'launch.mjs')) -or (Test-Path -LiteralPath (Join-Path $sub.FullName 'run.bat'))) {
          $SrcDir = $sub.FullName
          break
        }
      }
    }
    if (-not $SrcDir) {
      throw 'Downloaded archive did not contain a Need for Kassie installation.'
    }

    Write-Host "Installing into $InstallDir (preserving user saves)..."
    New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null

    $ExistingMap = Join-Path $InstallDir 'public\map\tiles.pack'
    $NewMap = Join-Path $SrcDir 'public\map\tiles.pack'
    if ((Test-Path -LiteralPath $ExistingMap -PathType Leaf) -and -not (Test-Path -LiteralPath $NewMap -PathType Leaf)) {
      $SavedMap = Join-Path $InstallDir '.nfk-keep-tiles.pack'
      Move-Item -LiteralPath $ExistingMap -Destination $SavedMap -Force
    }

    # Replace managed folders without touching user saves (window\, running.json), .node\, or data\.
    foreach ($managed in @('public', 'net', 'desktop', 'tools', 'node_modules')) {
      $mPath = Join-Path $InstallDir $managed
      if (Test-Path -LiteralPath $mPath) {
        Remove-Item -LiteralPath $mPath -Recurse -Force
      }
    }

    foreach ($item in (Get-ChildItem -LiteralPath $SrcDir -Force)) {
      Copy-Item -LiteralPath $item.FullName -Destination (Join-Path $InstallDir $item.Name) -Recurse -Force
    }

    if ($SavedMap -and (Test-Path -LiteralPath $SavedMap -PathType Leaf)) {
      $mapDir = Join-Path $InstallDir 'public\map'
      New-Item -ItemType Directory -Path $mapDir -Force | Out-Null
      Move-Item -LiteralPath $SavedMap -Destination (Join-Path $mapDir 'tiles.pack') -Force
      $SavedMap = $null
    }

    # Zero-admin automatic Node.js 24 LTS bootstrap if Node >= 20 is missing.
    if (-not $ExistingNode) {
      $WinArch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64' -or $env:PROCESSOR_ARCHITEW6432 -eq 'ARM64') { 'arm64' } else { 'x64' }
      Write-Host "Node.js 20+ not found - downloading portable Node.js 24 LTS ($WinArch) into $InstallDir\.node (no admin required)..."
      $NodeSumsPath = Join-Path $WorkDir 'node-shasums.txt'
      Invoke-Download -Uri "$NodeDistUrl/SHASUMS256.txt" -OutFile $NodeSumsPath

      $NodeSha = $null
      $NodeFile = $null
      $Pattern = "^\s*([0-9a-fA-F]{64})\s+\*?(node-v24\.[0-9]+\.[0-9]+-win-$WinArch\.zip)\s*$"
      foreach ($line in (Get-Content -LiteralPath $NodeSumsPath)) {
        if ($line -match $Pattern) {
          $NodeSha = $Matches[1].ToLowerInvariant()
          $NodeFile = $Matches[2]
          break
        }
      }
      if (-not $NodeFile) {
        throw "Could not find a Windows ($WinArch) Node.js 24 zip in $NodeDistUrl/SHASUMS256.txt."
      }

      $NodeZipPath = Join-Path $WorkDir $NodeFile
      Invoke-Download -Uri "$NodeDistUrl/$NodeFile" -OutFile $NodeZipPath
      $ActualNodeSha = (Get-FileHash -LiteralPath $NodeZipPath -Algorithm SHA256).Hash.ToLowerInvariant()
      if ($ActualNodeSha -ne $NodeSha) {
        throw "SHA-256 checksum mismatch for $NodeFile (expected $NodeSha, got $ActualNodeSha)."
      }
      Write-Host "Verified SHA-256 checksum for $NodeFile."

      $NodeExtract = Join-Path $WorkDir 'node-extract'
      New-Item -ItemType Directory -Path $NodeExtract -Force | Out-Null
      Assert-SafeZipArchive -ZipPath $NodeZipPath -DestDir $NodeExtract
      Expand-Archive -LiteralPath $NodeZipPath -DestinationPath $NodeExtract -Force
      $NodeSrc = Get-ChildItem -LiteralPath $NodeExtract -Directory | Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'node.exe') } | Select-Object -First 1
      if (-not $NodeSrc) {
        throw 'Extracted Node.js archive did not contain node.exe.'
      }

      $NodeDest = Join-Path $InstallDir '.node'
      if (Test-Path -LiteralPath $NodeDest) {
        Remove-Item -LiteralPath $NodeDest -Recurse -Force
      }
      Move-Item -LiteralPath $NodeSrc.FullName -Destination $NodeDest -Force
      $ExistingNode = Join-Path $NodeDest 'node.exe'
      Write-Host "Installed portable Node.js ($(& $ExistingNode -v)) into $NodeDest."
    }

    # Clear Mark-of-the-Web on downloaded files.
    Get-ChildItem -LiteralPath $InstallDir -Recurse -File -ErrorAction SilentlyContinue | Unblock-File -ErrorAction SilentlyContinue

    # Create Desktop & Start Menu shortcuts.
    $RunBat = Join-Path $InstallDir 'run.bat'
    $IconPng = Join-Path $InstallDir 'desktop\icon.png'
    $IconIco = Join-Path $InstallDir 'desktop\icon.ico'
    $HasIco = Write-IconFromPng -PngPath $IconPng -IcoPath $IconIco

    $WshShell = New-Object -ComObject WScript.Shell
    $DesktopLnk = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Need for Kassie.lnk'
    $StartMenuLnk = Join-Path ([Environment]::GetFolderPath('Programs')) 'Need for Kassie.lnk'

    foreach ($lnkPath in @($DesktopLnk, $StartMenuLnk)) {
      try {
        $lnkDir = Split-Path -Parent $lnkPath
        if ($lnkDir -and -not (Test-Path -LiteralPath $lnkDir)) {
          New-Item -ItemType Directory -Path $lnkDir -Force | Out-Null
        }
        $sc = $WshShell.CreateShortcut($lnkPath)
        $sc.TargetPath = $RunBat
        $sc.WorkingDirectory = $InstallDir
        $sc.Description = 'Play Need for Kassie'
        if ($HasIco) {
          $sc.IconLocation = "$IconIco,0"
        }
        $sc.Save()
      } catch {
        Write-Warning "Could not create shortcut at ${lnkPath}: $($_.Exception.Message)"
      }
    }

    Write-Host ''
    Write-Host "Need for Kassie $TagName is ready!"
    Write-Host "  Installed : $InstallDir"
    Write-Host "  Shortcuts : Desktop & Start Menu ('Need for Kassie')"

    if (-not $NoLaunch) {
      Write-Host 'Launching Need for Kassie...'
      Start-Process -FilePath $RunBat -WorkingDirectory $InstallDir
    }
  } finally {
    if ($SavedMap -and (Test-Path -LiteralPath $SavedMap -PathType Leaf)) {
      $mapDir = Join-Path $InstallDir 'public\map'
      New-Item -ItemType Directory -Path $mapDir -Force | Out-Null
      Move-Item -LiteralPath $SavedMap -Destination (Join-Path $mapDir 'tiles.pack') -Force
    }
    if (Test-Path -LiteralPath $WorkDir) {
      Remove-Item -LiteralPath $WorkDir -Recurse -Force -ErrorAction SilentlyContinue
    }
  }
}
