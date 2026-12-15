# APK_AGENT Zero-USB Windows Bootstrapper (888znq/EXTOS)
# Idempotent, zero-admin, portable install into C:\APK_AGENT + Desktop shortcut + auto-launch.
& {
  $ErrorActionPreference = 'Stop'
  $ProgressPreference = 'SilentlyContinue'
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

  $rawBase = 'https://raw.githubusercontent.com/888znq/EXTOS/main/apk-agent'
  $utf8NoBom = New-Object System.Text.UTF8Encoding($false)

  # 1. Pick writable install root (prefer C:\APK_AGENT, fallback to LocalAppData\APK_AGENT)
  $Root = 'C:\APK_AGENT'
  try {
    if (-not (Test-Path -LiteralPath $Root)) { New-Item -ItemType Directory -Path $Root -Force | Out-Null }
    $probe = Join-Path $Root '.write-probe'
    [System.IO.File]::WriteAllText($probe, 'ok', $utf8NoBom)
    Remove-Item -LiteralPath $probe -Force -ErrorAction SilentlyContinue
  } catch {
    $Root = Join-Path $env:LOCALAPPDATA 'APK_AGENT'
    New-Item -ItemType Directory -Path $Root -Force | Out-Null
  }

  $Bins   = Join-Path $Root 'bins'
  $Repos  = Join-Path $Root 'repos'
  $Gradle = Join-Path $Root 'gradle-home'
  $DlDir  = Join-Path $env:TEMP ('apk-agent-dl-' + (Get-Random))
  New-Item -ItemType Directory -Path $Bins, $Repos, $Gradle, $DlDir -Force | Out-Null

  Write-Host "`n============================================================" -ForegroundColor Cyan
  Write-Host "  EXTOS APK_AGENT BOOTSTRAPPER -> $Root" -ForegroundColor Cyan
  Write-Host "============================================================`n" -ForegroundColor Cyan

  function Step([string]$msg) { Write-Host "[STEP] $msg" -ForegroundColor Yellow }
  function Ok([string]$msg)   { Write-Host "[OK]   $msg" -ForegroundColor Green }

  function Download-File([string]$url, [string]$dest) {
    $curl = Get-Command 'curl.exe' -ErrorAction SilentlyContinue
    if ($curl) {
      & $curl.Source -fSL --retry 3 --retry-delay 2 --progress-bar -o $dest $url
      if ($LASTEXITCODE -eq 0 -and (Test-Path -LiteralPath $dest) -and (Get-Item -LiteralPath $dest).Length -gt 0) { return }
    }
    Invoke-WebRequest -Uri $url -OutFile $dest -UseBasicParsing -TimeoutSec 300
    if (-not (Test-Path -LiteralPath $dest) -or (Get-Item -LiteralPath $dest).Length -eq 0) {
      throw "Download failed: $url"
    }
  }

  function Expand-ZipFast([string]$zipPath, [string]$destDir) {
    New-Item -ItemType Directory -Path $destDir -Force | Out-Null
    $tar = Get-Command 'tar.exe' -ErrorAction SilentlyContinue
    if ($tar) {
      & $tar.Source -xf $zipPath -C $destDir
      if ($LASTEXITCODE -eq 0) { return }
    }
    Expand-Archive -LiteralPath $zipPath -DestinationPath $destDir -Force
  }

  try {
    # --- 1. Core agent files (~90 KB) ---
    Step 'Downloading APK_AGENT core files...'
    $coreZip = Join-Path $DlDir 'agent-core.zip'
    Download-File "$rawBase/agent-core.zip" $coreZip
    Expand-ZipFast $coreZip $Root
    Ok "Core installed in $Root"

    # --- 2. Portable Node.js LTS ---
    $nodeExe = Join-Path $Bins 'node\node.exe'
    if (Test-Path -LiteralPath $nodeExe) {
      Ok "Portable Node.js already present ($nodeExe)"
    } else {
      Step 'Downloading portable Node.js LTS (win-x64)...'
      $idx = Invoke-RestMethod -Uri 'https://nodejs.org/dist/index.json' -TimeoutSec 30
      $lts = $idx | Where-Object { $_.lts -and ($_.files -contains 'win-x64-zip') } | Select-Object -First 1
      $ver = if ($lts) { $lts.version } else { 'v22.12.0' }
      $nZip = Join-Path $DlDir "node-$ver.zip"
      $nTmp = Join-Path $DlDir 'node-ext'
      Download-File "https://nodejs.org/dist/$ver/node-$ver-win-x64.zip" $nZip
      Expand-ZipFast $nZip $nTmp
      $inner = Get-ChildItem -LiteralPath $nTmp -Directory | Select-Object -First 1
      $nodeDest = Join-Path $Bins 'node'
      if (Test-Path -LiteralPath $nodeDest) { Remove-Item -LiteralPath $nodeDest -Recurse -Force }
      Move-Item -LiteralPath $inner.FullName -Destination $nodeDest
      Ok "Node.js $ver ready"
    }

    # --- 3. Portable Git (MinGit 64-bit) ---
    $gitExe = Join-Path $Bins 'git\cmd\git.exe'
    if (Test-Path -LiteralPath $gitExe) {
      Ok "Portable Git already present ($gitExe)"
    } else {
      Step 'Downloading Portable MinGit (win-x64)...'
      $gitUrl = ''
      try {
        $rel = Invoke-RestMethod -Uri 'https://api.github.com/repos/git-for-windows/git/releases/latest' -Headers @{ 'User-Agent' = 'apk-agent-bootstrap' } -TimeoutSec 30
        $asset = $rel.assets | Where-Object { $_.name -match '^MinGit-.*-64-bit\.zip$' -and $_.name -notmatch 'busybox' } | Select-Object -First 1
        if ($asset) { $gitUrl = $asset.browser_download_url }
      } catch {}
      if ($gitUrl) {
        $gZip = Join-Path $DlDir 'mingit.zip'
        $gitDest = Join-Path $Bins 'git'
        Download-File $gitUrl $gZip
        Expand-ZipFast $gZip $gitDest
        Ok 'Portable MinGit ready'
      } elseif (Get-Command 'git.exe' -ErrorAction SilentlyContinue) {
        $gitExe = (Get-Command 'git.exe').Source
        Ok "Using host Git ($gitExe)"
      } else {
        throw 'Unable to resolve MinGit download URL and no host git.exe found.'
      }
    }

    # --- 4. Portable Temurin JDK 17 ---
    $javaExe = Join-Path $Bins 'jdk17\bin\java.exe'
    if (Test-Path -LiteralPath $javaExe) {
      Ok "Portable JDK 17 already present ($javaExe)"
    } else {
      Step 'Downloading Adoptium Temurin JDK 17 (win-x64)...'
      $jZip = Join-Path $DlDir 'jdk17.zip'
      $jTmp = Join-Path $DlDir 'jdk-ext'
      Download-File 'https://api.adoptium.net/v3/binary/latest/17/ga/windows/x64/jdk/hotspot/normal/eclipse?project=jdk' $jZip
      Expand-ZipFast $jZip $jTmp
      $innerJdk = Get-ChildItem -LiteralPath $jTmp -Directory | Select-Object -First 1
      $jdkDest = Join-Path $Bins 'jdk17'
      if (Test-Path -LiteralPath $jdkDest) { Remove-Item -LiteralPath $jdkDest -Recurse -Force }
      Move-Item -LiteralPath $innerJdk.FullName -Destination $jdkDest
      Ok 'Temurin JDK 17 ready'
    }

    # --- 5. Portable Android SDK (platform-tools, android-34, build-tools 34.0.0) ---
    $sdkRoot = Join-Path $Bins 'android-sdk'
    $adbExe  = Join-Path $sdkRoot 'platform-tools\adb.exe'
    $plat34  = Join-Path $sdkRoot 'platforms\android-34'
    $bt34    = Join-Path $sdkRoot 'build-tools\34.0.0'
    if ((Test-Path -LiteralPath $adbExe) -and (Test-Path -LiteralPath $plat34) -and (Test-Path -LiteralPath $bt34)) {
      Ok "Android SDK 34 + ADB already present ($sdkRoot)"
    } else {
      Step 'Downloading Android Command-Line Tools & installing SDK 34 + ADB...'
      $cmdUrl = 'https://dl.google.com/android/repository/commandlinetools-win-11076708_latest.zip'
      try {
        $html = (Invoke-WebRequest -Uri 'https://developer.android.com/studio' -UseBasicParsing -TimeoutSec 20).Content
        if ($html -match 'https://dl\.google\.com/android/repository/commandlinetools-win-[0-9]+_latest\.zip') {
          $cmdUrl = $Matches[0]
        }
      } catch {}

      $cZip = Join-Path $DlDir 'cmdline-tools.zip'
      $cTmp = Join-Path $DlDir 'cmdline-ext'
      Download-File $cmdUrl $cZip
      Expand-ZipFast $cZip $cTmp

      $latestDir = Join-Path $sdkRoot 'cmdline-tools\latest'
      if (Test-Path -LiteralPath $latestDir) { Remove-Item -LiteralPath $latestDir -Recurse -Force }
      New-Item -ItemType Directory -Path (Split-Path -Parent $latestDir) -Force | Out-Null
      $innerCmd = Join-Path $cTmp 'cmdline-tools'
      if (Test-Path -LiteralPath $innerCmd) {
        Move-Item -LiteralPath $innerCmd -Destination $latestDir
      } else {
        Move-Item -LiteralPath (Get-ChildItem -LiteralPath $cTmp -Directory | Select-Object -First 1).FullName -Destination $latestDir
      }

      $env:JAVA_HOME = Join-Path $Bins 'jdk17'
      $env:ANDROID_HOME = $sdkRoot
      $env:ANDROID_SDK_ROOT = $sdkRoot
      $env:PATH = "$env:JAVA_HOME\bin;$sdkRoot\platform-tools;$env:PATH"

      $sdkMgr = Join-Path $latestDir 'bin\sdkmanager.bat'
      $yesFile = Join-Path $DlDir 'yes.txt'
      [System.IO.File]::WriteAllText($yesFile, (("y`r`n") * 50), [System.Text.Encoding]::ASCII)

      Write-Host 'Accepting Android SDK licenses...' -ForegroundColor DarkGray
      cmd.exe /c "`"$sdkMgr`" --sdk_root=`"$sdkRoot`" --licenses < `"$yesFile`" >nul 2>&1"

      Write-Host 'Installing platform-tools, platforms;android-34, build-tools;34.0.0...' -ForegroundColor DarkGray
      & $sdkMgr "--sdk_root=$sdkRoot" 'platform-tools' 'platforms;android-34' 'build-tools;34.0.0'
      if ($LASTEXITCODE -ne 0) { throw 'sdkmanager failed installing Android SDK packages' }
      Ok 'Android SDK 34 + ADB ready'
    }

    # --- 6. Configure .env (local only; never stored in public repo) ---
    Step 'Configuring local .env credentials...'
    $envPath = Join-Path $Root '.env'
    $envMap = @{}
    if (Test-Path -LiteralPath $envPath) {
      foreach ($line in (Get-Content -LiteralPath $envPath)) {
        if ($line -match '^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$') {
          $envMap[$Matches[1]] = $Matches[2].Trim()
        }
      }
    }

    if ($env:APK_AGENT_GH_TOKEN) { $envMap['GITHUB_TOKEN'] = $env:APK_AGENT_GH_TOKEN.Trim() }
    if ($env:APK_AGENT_GEMINI_KEY) { $envMap['GEMINI_API_KEY'] = $env:APK_AGENT_GEMINI_KEY.Trim() }

    if (-not $envMap['GITHUB_TOKEN'] -and (Get-Command 'gh' -ErrorAction SilentlyContinue)) {
      $ghTok = (& gh auth token 2>$null)
      if ($LASTEXITCODE -eq 0 -and $ghTok) { $envMap['GITHUB_TOKEN'] = $ghTok.Trim() }
    }
    if (-not $envMap['GITHUB_TOKEN']) {
      $inTok = Read-Host 'Enter GitHub PAT for 888znq (needed for GitHub sync/push; press Enter to skip)'
      if ($inTok) { $envMap['GITHUB_TOKEN'] = $inTok.Trim() }
    }
    if (-not $envMap['GEMINI_API_KEY']) {
      $inGem = Read-Host 'Optional Gemini API Key for local.properties (press Enter to skip)'
      if ($inGem) { $envMap['GEMINI_API_KEY'] = $inGem.Trim() }
    }

    $envLines = @()
    foreach ($k in ($envMap.Keys | Sort-Object)) {
      if ($envMap[$k]) { $envLines += "${k}=$($envMap[$k])" }
    }
    if ($envLines.Count -gt 0) {
      [System.IO.File]::WriteAllText($envPath, ($envLines -join "`n") + "`n", $utf8NoBom)
      Ok ".env configured ($($envLines.Count) key(s))"
    } else {
      Write-Host '[WARN] .env has no tokens yet — edit C:\APK_AGENT\.env later if git push requires auth.' -ForegroundColor Yellow
    }

    # Scrub temporary env vars from current shell
    Remove-Item Env:APK_AGENT_GH_TOKEN -ErrorAction SilentlyContinue
    Remove-Item Env:APK_AGENT_GEMINI_KEY -ErrorAction SilentlyContinue

    # --- 7. Clone/Sync APK repos + Sherpa-ONNX AAR + local.properties ---
    $sdkEsc = $sdkRoot -replace '\\', '\\' -replace ':', '\:'
    $aarUrl = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/v2.0.3/sherpa-onnx-2.0.3.aar'
    $aarCache = Join-Path $DlDir 'sherpa-onnx-2.0.3.aar'

    foreach ($repo in @('selfpatch-apk', 'ptt-apk')) {
      $rDir = Join-Path $Repos $repo
      if (-not (Test-Path -LiteralPath (Join-Path $rDir '.git'))) {
        Step "Cloning 888znq/$repo..."
        & $gitExe clone "https://github.com/888znq/$repo.git" $rDir
        if ($LASTEXITCODE -ne 0) { throw "git clone failed for $repo" }
      } else {
        Ok "Repo already cloned: $repo"
      }

      # Ensure local.properties points to portable Android SDK
      $lpLines = @("sdk.dir=$sdkEsc")
      if ($envMap['GEMINI_API_KEY']) { $lpLines += "gemini.api.key=$($envMap['GEMINI_API_KEY'])" }
      [System.IO.File]::WriteAllText((Join-Path $rDir 'local.properties'), ($lpLines -join "`n") + "`n", $utf8NoBom)

      # Ensure sherpa-onnx-2.0.3.aar exists for local Gradle builds
      $aarDest = Join-Path $rDir 'app\libs\sherpa-onnx-2.0.3.aar'
      if (-not (Test-Path -LiteralPath $aarDest)) {
        if (-not (Test-Path -LiteralPath $aarCache)) {
          Step 'Downloading sherpa-onnx-2.0.3.aar (for offline local Gradle builds)...'
          Download-File $aarUrl $aarCache
        }
        New-Item -ItemType Directory -Path (Split-Path -Parent $aarDest) -Force | Out-Null
        Copy-Item -LiteralPath $aarCache -Destination $aarDest -Force
        Ok "Placed sherpa-onnx-2.0.3.aar in $repo"
      }
    }

    # --- 8. Create Desktop Shortcut (APK AGENT.lnk) ---
    Step 'Creating Desktop shortcut (APK AGENT.lnk)...'
    $desktopDir = [Environment]::GetFolderPath('Desktop')
    $lnkPath = Join-Path $desktopDir 'APK AGENT.lnk'
    $batPath = Join-Path $Root 'APK_AGENT.bat'
    $wsh = New-Object -ComObject WScript.Shell
    $sc = $wsh.CreateShortcut($lnkPath)
    $sc.TargetPath = $batPath
    $sc.WorkingDirectory = $Root
    $sc.Description = 'Launch Local APK Agent (127.0.0.1:4888) for EXTOS'
    $sc.IconLocation = "$env:SystemRoot\System32\shell32.dll,13"
    $sc.Save()
    Ok "Desktop shortcut created: $lnkPath"

    # --- 9. Launch APK_AGENT.bat now & verify /health ---
    $alive = $false
    try {
      $h = Invoke-RestMethod -Uri 'http://127.0.0.1:4888/health' -TimeoutSec 2
      if ($h.ok) { $alive = $true }
    } catch {}

    if (-not $alive) {
      Step 'Launching APK_AGENT.bat...'
      Start-Process -FilePath $batPath -WorkingDirectory $Root
      for ($i = 0; $i -lt 15; $i++) {
        Start-Sleep -Seconds 1
        try {
          $h = Invoke-RestMethod -Uri 'http://127.0.0.1:4888/health' -TimeoutSec 2
          if ($h.ok) { $alive = $true; break }
        } catch {}
      }
    }

    Write-Host "`n============================================================" -ForegroundColor Green
    if ($alive) {
      Write-Host "  READY: APK_AGENT LIVE @ http://127.0.0.1:4888" -ForegroundColor Green
    } else {
      Write-Host "  INSTALLED: Launch via Desktop shortcut -> APK AGENT" -ForegroundColor Yellow
    }
    Write-Host "  Folder   : $Root" -ForegroundColor Cyan
    Write-Host "  Shortcut : $lnkPath" -ForegroundColor Cyan
    Write-Host "  Next time: Just double-click 'APK AGENT' on your Desktop." -ForegroundColor White
    Write-Host "  In EXTOS : Click '3. ENGINE' to switch to 3 green local gates." -ForegroundColor White
    Write-Host "============================================================`n" -ForegroundColor Green
  } finally {
    if (Test-Path -LiteralPath $DlDir) {
      Remove-Item -LiteralPath $DlDir -Recurse -Force -ErrorAction SilentlyContinue
    }
  }
}