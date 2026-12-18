<#
.SYNOPSIS
  Build and run the Vegapunk no-network target test container (`TestRunnerPort` base).
.DESCRIPTION
  Prepared for Sourjya-Saha/marked (Node 22 + npm ci + npm test).
  Host secrets are never passed to the container, and runtime execution uses `--network=none`.
#>
param(
  [Parameter(Mandatory = $true)]
  [string]$TargetRepoDir,
  [string]$WorktreeDir = "",
  [string]$ImageName = "vegapunk-target-runner:latest",
  [string]$TestCommand = "npm test",
  [switch]$BuildOnly,
  [switch]$VerifyIsolation
)

$ErrorActionPreference = "Stop"
$DockerfilePath = Join-Path $PSScriptRoot "..\docker\test-runner\Dockerfile"

if (-not (Test-Path $TargetRepoDir)) {
  throw "TargetRepoDir does not exist: $TargetRepoDir"
}

$workDir = if ($WorktreeDir) { $WorktreeDir } else { $TargetRepoDir }
$resolvedTarget = (Resolve-Path $TargetRepoDir).Path
$resolvedWork = (Resolve-Path $workDir).Path

Write-Host "Building $ImageName from $resolvedTarget ..."
docker build -f $DockerfilePath -t $ImageName $resolvedTarget
if ($LASTEXITCODE -ne 0) {
  throw "docker build failed with exit code $LASTEXITCODE"
}

if ($BuildOnly) {
  exit 0
}

$commonArgs = @(
  "run", "--rm",
  "--network=none",
  "--read-only",
  "--tmpfs=/tmp:rw,exec,nosuid,nodev,size=512m",
  "--cap-drop=ALL",
  "--security-opt=no-new-privileges:true",
  "--memory=2g",
  "--pids-limit=256",
  "--cpus=2"
)

if ($VerifyIsolation) {
  Write-Host "Verifying outbound network is blocked inside --network=none ..."
  & docker @commonArgs --entrypoint node $ImageName -e "fetch('https://example.com').then(() => process.exit(1)).catch(() => process.exit(0))"
  if ($LASTEXITCODE -ne 0) {
    throw "Network isolation check failed!"
  }
  Write-Host "Network isolation verified (outbound fetch blocked)."
}

Write-Host "Running '$TestCommand' in no-network container against $resolvedWork ..."
& docker @commonArgs -v "${resolvedWork}:/workspace:ro" -e "VEGAPUNK_TEST_CMD=$TestCommand" $ImageName
exit $LASTEXITCODE
