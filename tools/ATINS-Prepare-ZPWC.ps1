param(
    [Parameter(Mandatory = $true)]
    [string]$RepoPath,

    [Parameter(Mandatory = $false)]
    [string]$BaseUrl,

    [Parameter(Mandatory = $false)]
    [string]$Endpoint = "/api/service",

    [switch]$StaticOnly,

    [switch]$AiSdkReview
)

$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "atins-report-presentation.ps1")

if ($StaticOnly -and -not [string]::IsNullOrWhiteSpace($BaseUrl)) {
    throw "Kontrola statyczna nie przyjmuje adresu wdrożenia."
}

$toolsDir = $PSScriptRoot

$staticScript = Join-Path $toolsDir "review-zpwc-safe.ps1"
$runtimeScript = Join-Path $toolsDir "review-zpwc-runtime-safe.ps1"

if (-not (Test-Path $RepoPath)) {
    throw "Nie znaleziono repozytorium: $RepoPath"
}

if (-not (Test-Path $staticScript)) {
    throw "Brakuje skryptu kontroli statycznej: $staticScript"
}

if (-not (Test-Path $runtimeScript)) {
    throw "Brakuje skryptu kontroli działania: $runtimeScript"
}

Write-Host ""
Write-Host "=== ATINS ZPWC — przygotowanie raportu ==="
Write-Host "Repo: $RepoPath"
Write-Host ""

# ------------------------------------------------------------
# STATIC PRECHECK
# ------------------------------------------------------------
Write-Host "=== Kontrola statyczna ==="

$global:LASTEXITCODE = 0
& $staticScript -RepoPath $RepoPath -StaticOnly:$StaticOnly -AiSdkReview:$AiSdkReview
$callSuccess = $?
if (-not $callSuccess -or $global:LASTEXITCODE -ne 0) {
    throw 'ZPWC_STATIC_REVIEW_FAILED'
}

# ------------------------------------------------------------
# RUNTIME PRECHECK
# ------------------------------------------------------------
Write-Host ""
Write-Host "=== Kontrola działania wdrożenia ==="

$global:LASTEXITCODE = 0
if ([string]::IsNullOrWhiteSpace($BaseUrl)) {
    & $runtimeScript `
        -RepoPath $RepoPath `
        -Endpoint $Endpoint
}
else {
    & $runtimeScript `
        -RepoPath $RepoPath `
        -BaseUrl $BaseUrl `
        -Endpoint $Endpoint
}

# ------------------------------------------------------------
$callSuccess = $?
if (-not $callSuccess -or $global:LASTEXITCODE -ne 0) {
    throw 'ZPWC_RUNTIME_REVIEW_FAILED'
}

# REPORT PATHS
# ------------------------------------------------------------
$repoName = Split-Path $RepoPath -Leaf
$root = Split-Path $toolsDir -Parent
$reportDir = Join-Path (Join-Path $root "reports") $repoName

$staticReport = Join-Path $reportDir "_ATINS_PRECHECK_ZPWC.txt"
$runtimeReport = Join-Path $reportDir "_ATINS_RUNTIME_REVIEW_ZPWC.txt"
$combinedReport = Join-Path $reportDir "_ATINS_PRECHECK_ZPWC_COMBINED.txt"

if (-not (Test-Path $staticReport)) {
    throw "Nie wygenerowano raportu statycznego ZPWC: $staticReport"
}

if (-not (Test-Path $runtimeReport)) {
    throw "Nie wygenerowano raportu z kontroli działania ZPWC: $runtimeReport"
}

# ------------------------------------------------------------
# COMBINED REPORT
# ------------------------------------------------------------
$legend = $atinsReportLegend -join [Environment]::NewLine
# Keep the standalone files intact and show their shared elements once in the combined report.
$standaloneElements = '(?m)^' + [regex]::Escape($atinsReportNotice) + '\r?\n|' +
    '(?:\r?\n){2}' + [regex]::Escape($legend) + '(?:\r?\n)*\z'
$staticText = (Get-Content -LiteralPath $staticReport -Raw -Encoding UTF8) -creplace $standaloneElements, ''
$runtimeText = (Get-Content -LiteralPath $runtimeReport -Raw -Encoding UTF8) -creplace $standaloneElements, ''

$headRaw = git -C $RepoPath rev-parse --short HEAD 2>$null
$branchRaw = git -C $RepoPath branch --show-current 2>$null

$head = if ([string]::IsNullOrWhiteSpace([string]$headRaw)) {
    "UNKNOWN"
}
else {
    [string]$headRaw
}

$branch = if ([string]::IsNullOrWhiteSpace([string]$branchRaw)) {
    "detached HEAD"
}
else {
    [string]$branchRaw
}

$combined = @"
ATINS ZPWC — zbiorczy raport kontroli technicznej
$atinsReportNotice

Repo: $RepoPath
Branch: $branch
HEAD: $head
BaseUrl: $BaseUrl
Endpoint: $Endpoint

============================================================
KONTROLA STATYCZNA
============================================================

$staticText

============================================================
KONTROLA DZIAŁANIA WDROŻENIA
============================================================

$runtimeText

============================================================
INTERPRETACJA I OGRANICZENIA
============================================================

Status PASS w kontroli statycznej nie potwierdza dostępności publicznego wdrożenia.
Status PASS w kontroli działania nie potwierdza poprawności logiki biznesowej.
Przy braku BaseUrl nie przeprowadzono weryfikacji działania wdrożenia.
Ustalenia wymagają weryfikacji przez prowadzącego.

$legend
"@

[System.IO.File]::WriteAllText(
    $combinedReport,
    $combined,
    [System.Text.UTF8Encoding]::new($false)
)

Write-Host ""
Write-Host "=== Raport ZPWC gotowy ==="
Write-Host "Raport statyczny: $staticReport"
Write-Host "Raport z kontroli działania: $runtimeReport"
Write-Host "Raport zbiorczy: $combinedReport"
Write-Host ""
Write-Host "Wymagana weryfikacja przez prowadzącego."
