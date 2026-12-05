param(
    [Parameter(Mandatory = $true)]
    [string]$RepoPath,

    [switch]$StaticOnly,

    [switch]$AiSdkReview
)

$ErrorActionPreference = "Stop"

$toolsDir = $PSScriptRoot
$reviewScript = Join-Path $toolsDir "review-tb-safe.ps1"

if (-not (Test-Path $reviewScript)) {
    throw "Brakuje skryptu kontroli: $reviewScript"
}

if (-not (Test-Path $RepoPath)) {
    throw "Nie znaleziono repozytorium: $RepoPath"
}

Write-Host ""
Write-Host "=== ATINS TB — przygotowanie raportu ==="
Write-Host "Repo: $RepoPath"
Write-Host ""

$global:LASTEXITCODE = 0
& $reviewScript -RepoPath $RepoPath -StaticOnly:$StaticOnly -AiSdkReview:$AiSdkReview
$callSuccess = $?

if (-not $callSuccess -or $global:LASTEXITCODE -ne 0) {
    throw 'TB_REVIEW_FAILED'
}

$repoName = Split-Path $RepoPath -Leaf
$root = Split-Path $toolsDir -Parent
$reportDir = Join-Path (Join-Path $root "reports") $repoName
$reportPath = Join-Path $reportDir "_ATINS_PRECHECK_TB.txt"

if (-not (Test-Path $reportPath)) {
    throw "Nie wygenerowano raportu TB: $reportPath"
}

Write-Host ""
Write-Host "=== Raport TB gotowy ==="
Write-Host "Raport: $reportPath"
Write-Host ""
Write-Host "Wymagana weryfikacja przez prowadzącego."
