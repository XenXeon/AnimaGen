# AnimaGen setup for Windows. Run from the repository folder:
#   powershell -ExecutionPolicy Bypass -File scripts\setup.ps1            # app only
#   powershell -ExecutionPolicy Bypass -File scripts\setup.ps1 -Voice     # + offline narration (about 400 MB)
#   powershell -ExecutionPolicy Bypass -File scripts\setup.ps1 -LipSync   # + Rhubarb lip-sync
#   powershell -ExecutionPolicy Bypass -File scripts\setup.ps1 -Web       # + web layers (HyperFrames runtime, browser check)
# The optional built-in AI model (2.5 GB) is installed from Studio's Generate panel.
param([switch]$Voice, [switch]$LipSync, [switch]$Web)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

function Say($m) { Write-Host "==> $m" -ForegroundColor Cyan }
function Need($cmd, $hint) { if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) { Write-Host "Missing: $cmd. $hint" -ForegroundColor Yellow; return $false }; return $true }

Say 'Checking Node.js (22 or newer)'
if (-not (Need 'node' 'Install it with: winget install OpenJS.NodeJS.LTS')) { exit 1 }
$major = [int]((node -v).TrimStart('v').Split('.')[0])
if ($major -lt 22) { Write-Host "Node $(node -v) is too old; AnimaGen needs 22+." -ForegroundColor Yellow; exit 1 }

Say 'Checking ffmpeg'
$ff = Get-Command ffmpeg -ErrorAction SilentlyContinue
$wg = Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Packages'
$hasWg = (Test-Path $wg) -and [bool](Get-ChildItem $wg -Filter '*FFmpeg*' -ErrorAction SilentlyContinue)
if (-not $ff -and -not $hasWg) {
  Write-Host 'ffmpeg not found. Install it with: winget install Gyan.FFmpeg   (then open a new terminal)' -ForegroundColor Yellow
}

Say 'Installing packages and building'
npm install --no-fund --no-audit
node build.mjs

if ($Voice) {
  Say 'Offline voice: Python environment in audio\.venv'
  $py = $null
  foreach ($v in '3.12', '3.11', '3.10') { try { & py "-$v" -c 'import sys' 2>$null; if ($LASTEXITCODE -eq 0) { $py = @('py', "-$v"); break } } catch {} }
  if (-not $py) { if (Get-Command python -ErrorAction SilentlyContinue) { $py = @('python') } else { Write-Host 'Python 3.10-3.12 not found: winget install Python.Python.3.12' -ForegroundColor Yellow; exit 1 } }
  if (-not (Test-Path 'audio\.venv')) { $pyArgs = @($py | Select-Object -Skip 1); & $py[0] @pyArgs -m venv audio\.venv }
  & audio\.venv\Scripts\python.exe -m pip install --upgrade pip
  & audio\.venv\Scripts\python.exe -m pip install -r audio\requirements.txt
  Say 'Offline voice: Kokoro model files (about 340 MB) into audio\models'
  New-Item -ItemType Directory -Force audio\models | Out-Null
  $base = 'https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0'
  foreach ($f in 'kokoro-v1.0.onnx', 'voices-v1.0.bin') {
    if (-not (Test-Path "audio\models\$f")) { Invoke-WebRequest "$base/$f" -OutFile "audio\models\$f" }
  }
  Write-Host 'Word timing (faster-whisper) downloads its small model on first use.'
}

if ($LipSync) {
  Say 'Lip-sync: Rhubarb into audio\rhubarb'
  New-Item -ItemType Directory -Force audio\rhubarb | Out-Null
  $zip = 'audio\rhubarb\rhubarb.zip'
  Invoke-WebRequest 'https://github.com/DanielSWolf/rhubarb-lip-sync/releases/download/v1.14.0/Rhubarb-Lip-Sync-1.14.0-Windows.zip' -OutFile $zip
  Expand-Archive $zip -DestinationPath audio\rhubarb -Force
  Remove-Item $zip
}

if ($Web) {
  Say 'Web layers: HyperFrames runtime (optional package) and a Chromium browser'
  npm install --no-fund --no-audit --include=optional
  if (-not (Test-Path 'node_modules\@hyperframes\core\dist\hyperframe.runtime.iife.js')) { Write-Host 'The HyperFrames runtime did not install; pages that bring their own window.__hf still work.' -ForegroundColor Yellow }
  # Web layers use the Edge or Chrome already on this computer (Edge ships with Windows), driven
  # headless. Any GPU works through Chrome's ANGLE (Direct3D 11); without one, SwiftShader on the CPU.
  $gpu = node bin\animagen.mjs web gpu --json | Select-Object -Last 1 | ConvertFrom-Json
  if ($gpu.ok) { Write-Host "Web layers render with: $($gpu.renderer)" } else { Write-Host "No browser for web layers: $($gpu.error.message)" -ForegroundColor Yellow; Write-Host 'Install Edge or Chrome, or set ANIMAGEN_BROWSER to a Chromium executable.' -ForegroundColor Yellow }
}

Say 'Done. Start the app with: "AnimaGen Studio.cmd" (or: node bin\animagen.mjs studio --open)'
