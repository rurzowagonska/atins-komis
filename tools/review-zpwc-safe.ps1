param(
    [Parameter(Mandatory = $true)]
    [string]$RepoPath,

    [switch]$StaticOnly,

    [switch]$AiSdkReview
)

$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "atins-report-presentation.ps1")

function Add-Finding {
    param(
        [string]$Area,
        [ValidateSet("PASS","WARN","FAIL","INFO")]
        [string]$Status,
        [string]$Observation,
        [string]$Evidence
    )

    $script:Findings += [PSCustomObject]@{
        Area        = $Area
        Status      = $Status
        Observation = $Observation
        Evidence    = $Evidence
    }
}

function Read-TextSafe {
    param([string]$Path)

    if (-not (Test-Path $Path)) {
        return ""
    }

    $value = Get-Content -LiteralPath $Path -Raw -ErrorAction Stop

    if ($null -eq $value) {
        return ""
    }

    return [string]$value
}

if (-not (Test-Path $RepoPath)) {
    throw "Nie znaleziono repozytorium: $RepoPath"
}

if (-not (Test-Path (Join-Path $RepoPath ".git"))) {
    throw "Ścieżka nie wskazuje repozytorium Git: $RepoPath"
}

$Findings = @()

Write-Host ""
Write-Host "=== ATINS ZPWC — kontrola statyczna ==="
Write-Host "Repo: $RepoPath"
Write-Host ""

$branchRaw = git -C $RepoPath branch --show-current 2>$null
$headRaw = git -C $RepoPath rev-parse --short HEAD 2>$null
$tracked = @(git -C $RepoPath ls-tree -r --name-only HEAD)

$branch = if ([string]::IsNullOrWhiteSpace([string]$branchRaw)) {
    "detached HEAD"
}
else {
    [string]$branchRaw
}

if ([string]::IsNullOrWhiteSpace([string]$headRaw)) {
    throw "Nie można ustalić HEAD repozytorium."
}

$head = [string]$headRaw

Add-Finding "Git" "INFO" "Stan sprawdzanego repozytorium" "branch=$branch; HEAD=$head"

# ------------------------------------------------------------
# REQUIRED FILES
# ------------------------------------------------------------
foreach ($required in @(".env.example", "package.json", "README_AUDIT.md")) {
    if (Test-Path (Join-Path $RepoPath $required)) {
        Add-Finding "Required file" "PASS" "Plik istnieje" $required
    }
    else {
        Add-Finding "Required file" "FAIL" "Brakuje wymaganego pliku" $required
    }
}

# ------------------------------------------------------------
# FORBIDDEN TRACKED FILES
# ------------------------------------------------------------
$forbidden = @(
    $tracked | Where-Object {
        $_ -eq ".env" -or
        $_ -eq ".env.local" -or
        $_ -like "node_modules/*"
    }
)

if ($forbidden.Count -eq 0) {
    Add-Finding "Secrets / tracked files" "PASS" "Nie wykryto niedozwolonych plików śledzonych przez Git" "Statyczna kontrola Git"
}
else {
    Add-Finding "Secrets / tracked files" "FAIL" "Wykryto niedozwolone pliki śledzone przez Git" ($forbidden -join ", ")
}

# ------------------------------------------------------------
# CODE INVENTORY
# ------------------------------------------------------------
$codeFiles = @(
    $tracked | Where-Object {
        $_ -match "\.(js|mjs|cjs|ts|jsx|tsx)$"
    }
)

$serverlessFiles = @()
$allCode = ""

foreach ($relative in $codeFiles) {
    $full = Join-Path $RepoPath $relative
    $content = Read-TextSafe -Path $full

    if ([string]::IsNullOrWhiteSpace($content)) {
        continue
    }

    $allCode += "`n" + $content

    $looksLikeServerlessPath =
        $relative -match "(?i)(^|/)(api|functions|serverless)(/|$)"

    $looksLikeServerlessCode =
        $content -match "(?i)export\s+async\s+function\s+(GET|POST|PUT|PATCH|DELETE)\b" -or
        $content -match "(?i)export\s+default\s+async\s+function" -or
        $content -match "(?i)\bResponse\.json\s*\(" -or
        $content -match "(?i)\bNextResponse\.json\s*\("

    if ($looksLikeServerlessPath -or $looksLikeServerlessCode) {
        $serverlessFiles += $relative
    }
}

if ($serverlessFiles.Count -gt 0) {
    Add-Finding "ZPWC serverless" "PASS" "Wykryto wskaźniki implementacji funkcji serverless" (($serverlessFiles | Select-Object -Unique) -join ", ")
}
else {
    Add-Finding "ZPWC serverless" "FAIL" "Nie wykryto wskaźników implementacji funkcji serverless" "Brak wykrytych wskaźników funkcji"
}

# ------------------------------------------------------------
# SERVICE-TO-SERVICE
# ------------------------------------------------------------
$hasServiceToService =
    $allCode -match "(?i)\bfetch\s*\(" -or
    $allCode -match "(?i)\baxios\b" -or
    $allCode -match "(?i)\bgenerateText\s*\(" -or
    $allCode -match "(?i)@ai-sdk/" -or
    $allCode -match "(?i)\bhttps?://"

if ($hasServiceToService) {
    Add-Finding "ZPWC service-to-service" "INFO" "Wykryto wskaźnik integracji między usługami" "STATIC_HEURISTIC"
}
elseif ($serverlessFiles.Count -gt 0) {
    Add-Finding "ZPWC service-to-service" "WARN" "Nie wykryto jednoznacznego wskaźnika integracji między usługami" "Sprawdź ręcznie"
}
else {
    Add-Finding "ZPWC service-to-service" "INFO" "Brak wykrytej implementacji funkcji serverless do sprawdzenia" "Bez dalszych wniosków"
}

# ------------------------------------------------------------
# DEPLOYMENT EVIDENCE
# ------------------------------------------------------------
$deploymentEvidence = @()

foreach ($candidate in @(
    "README_AUDIT.md",
    "README.md",
    "vercel.json"
)) {
    $full = Join-Path $RepoPath $candidate

    if (Test-Path $full) {
        $content = Read-TextSafe -Path $full

        if ($content -match "(?i)https://[a-z0-9.-]+\.vercel\.app") {
            $deploymentEvidence += $candidate
        }
    }
}

if ($deploymentEvidence.Count -gt 0) {
    Add-Finding "ZPWC deployment" "INFO" "Wykryto adres wdrożenia. Działanie: NOT_VERIFIED" ($deploymentEvidence -join ", ")
}
else {
    Add-Finding "ZPWC deployment" "WARN" "Nie wykryto adresu wdrożenia" "Sprawdź działanie wdrożenia"
}

# ------------------------------------------------------------
# POSTMAN
# ------------------------------------------------------------
$postmanFiles = @(
    $tracked | Where-Object {
        $_ -match "(?i)postman.*\.json$|.*collection.*\.json$"
    }
)

if ($postmanFiles.Count -gt 0) {
    Add-Finding "ZPWC Postman" "PASS" "Wykryto pliki wskazujące na użycie Postman" ($postmanFiles -join ", ")
}
else {
    Add-Finding "ZPWC Postman" "WARN" "Nie wykryto kolekcji Postman" "Dowód wymagany w profilu ZPWC"
}

# ------------------------------------------------------------
# OBSERVABILITY
# ------------------------------------------------------------
$hasLogging =
    $allCode -match "(?i)\bconsole\.(log|info|warn|error)\s*\(" -or
    $allCode -match "(?i)\blogger\." -or
    $allCode -match "(?i)\brequestId\b" -or
    $allCode -match "(?i)\bcorrelationId\b"

if ($hasLogging) {
    Add-Finding "ZPWC observability" "INFO" "Wykryto wskaźnik rejestrowania zdarzeń lub diagnostyki" "STATIC_HEURISTIC"
}
else {
    Add-Finding "ZPWC observability" "WARN" "Nie wykryto jednoznacznego wskaźnika obserwowalności" "Sprawdź ręcznie logi lub monitoring"
}

# ------------------------------------------------------------
# CI/CD
# ------------------------------------------------------------
$workflowFiles = @(
    $tracked | Where-Object {
        $_ -match "(?i)^\.github/workflows/.+\.ya?ml$"
    }
)

if ($workflowFiles.Count -gt 0) {
    Add-Finding "ZPWC CI/CD" "PASS" "Wykryto przepływ GitHub Actions" ($workflowFiles -join ", ")
}
else {
    Add-Finding "ZPWC CI/CD" "WARN" "Nie wykryto przepływu GitHub Actions" "Sprawdź automatyzację wdrożenia"
}

# ------------------------------------------------------------
# README_AUDIT
# ------------------------------------------------------------
$readmePath = Join-Path $RepoPath "README_AUDIT.md"

if (Test-Path $readmePath) {
    $readme = Read-TextSafe -Path $readmePath

    $auditElements = @(
        "cel",
        "uruchom",
        "test",
        "wynik",
        "ogranic"
    )

    $missingAudit = @(
        $auditElements | Where-Object {
            $readme -notmatch "(?i)$([regex]::Escape($_))"
        }
    )

    if ($missingAudit.Count -eq 0) {
        Add-Finding "README_AUDIT" "PASS" "Wykryto oczekiwane sekcje audytu" "cel, uruchomienie, testy, wyniki, ograniczenia"
    }
    else {
        Add-Finding "README_AUDIT" "WARN" "Plik README_AUDIT.md może być niekompletny" ("Nie wykryto wzorców: " + ($missingAudit -join ", "))
    }
}

# ------------------------------------------------------------
# TESTS
# ------------------------------------------------------------
$testFiles = @(
    $tracked | Where-Object {
        $_ -match "(?i)(^|/)(tests?|__tests__)(/|$)" -or
        $_ -match "(?i)\.(test|spec)\.(js|ts|mjs|cjs)$"
    }
)

if ($testFiles.Count -gt 0) {
    Add-Finding "Tests" "INFO" "Wykryto pliki testów. Wykonanie: NOT_VERIFIED" ($testFiles -join ", ")
}
else {
    Add-Finding "Tests" "WARN" "Nie wykryto plików testów" "Sprawdź ręcznie dowody testowania"
}

# ------------------------------------------------------------
# NPM CHECKS
# ------------------------------------------------------------
$packagePath = Join-Path $RepoPath "package.json"

if (Test-Path $packagePath) {
    try {
        $package = (Read-TextSafe -Path $packagePath) | ConvertFrom-Json
        $scriptNames = @()

        if ($null -ne $package.scripts) {
            $scriptNames = @($package.scripts.PSObject.Properties.Name)
        }

        foreach ($expected in @("check:syntax", "typecheck")) {
            if ($scriptNames -notcontains $expected) {
                Add-Finding "npm:$expected" "WARN" "Brak deklaracji skryptu" "package.json"
                continue
            }

            if ($StaticOnly) {
                Add-Finding "npm:$expected" "INFO" "Pominięto wykonanie skryptu" "STATIC_ONLY; NOT_VERIFIED"
                continue
            }

            $output = @(
                & $(if ($IsWindows) { "npm.cmd" } else { "npm" }) --prefix $RepoPath run $expected 2>&1
            )

            $exitCode = $LASTEXITCODE

            if ($exitCode -eq 0) {
                Add-Finding "npm:$expected" "PASS" "Skrypt zakończył się pomyślnie" "ExitCode=0"
            }
            else {
                Add-Finding "npm:$expected" "FAIL" "Skrypt zakończył się błędem" "ExitCode=$exitCode"
            }
        }
    }
    catch {
        Add-Finding "package.json" "FAIL" "Nie można przetworzyć package.json" "Pominięto szczegóły błędu. Wymagana weryfikacja ręczna"
    }
}

# ------------------------------------------------------------
# SECURITY HEURISTICS
# ------------------------------------------------------------
if ($allCode -match "(?i)console\.(log|info|warn|error)\s*\([^)]*(API_KEY|TOKEN|PASSWORD|DATABASE_URL)") {
    Add-Finding "Security logging" "FAIL" "Wykryto wskaźnik możliwego zapisywania sekretów w dzienniku" "Heurystyka statyczna"
}
else {
    Add-Finding "Security logging" "PASS" "Nie wykryto jawnego wskaźnika zapisywania sekretów w dzienniku" "Heurystyka statyczna"
}

if ($allCode -match "(?i)(postgres(ql)?://|sk-[a-zA-Z0-9]{16,}|Bearer\s+[a-zA-Z0-9._-]{16,})") {
    Add-Finding "Security secrets" "FAIL" "Wykryto możliwy sekret zapisany wprost w kodzie" "Heurystyka statyczna"
}
else {
    Add-Finding "Security secrets" "PASS" "Nie wykryto jawnego sekretu zapisanego wprost w kodzie" "Heurystyka statyczna"
}

# ------------------------------------------------------------

# AI SDK PRECHECK
if ($AiSdkReview) {
    $aiSdkScript = Join-Path $PSScriptRoot "review-ai-sdk-safe.ps1"

    if (-not (Test-Path -LiteralPath $aiSdkScript -PathType Leaf)) {
        throw "Brakuje modułu kontroli Vercel AI SDK"
    }

    $Findings += @(& $aiSdkScript -RepoPath $RepoPath -Profile "ZPWC")
}

# ------------------------------------------------------------
# OUTPUT
# ------------------------------------------------------------
Write-Host ""
$Findings | Format-Table -Property $atinsReportColumns -AutoSize -Wrap

$passCount = @($Findings | Where-Object Status -eq "PASS").Count
$warnCount = @($Findings | Where-Object Status -eq "WARN").Count
$failCount = @($Findings | Where-Object Status -eq "FAIL").Count
$infoCount = @($Findings | Where-Object Status -eq "INFO").Count

Write-Host ""
$notVerifiedCount = @($Findings | Where-Object Status -eq "NOT_VERIFIED").Count
$notApplicableCount = @($Findings | Where-Object Status -eq "NOT_APPLICABLE").Count
Write-Host "PASS: $passCount | WARN: $warnCount | FAIL: $failCount | INFO: $infoCount | NOT_VERIFIED: $notVerifiedCount | NOT_APPLICABLE: $notApplicableCount"
Write-Host ""
Write-Host "ZAKRES BEZPIECZNEJ KONTROLI"
Write-Host "- kontrola nie odczytuje sekretów studenta"
Write-Host "- kontrola nie wywołuje usług zewnętrznych"
Write-Host "- kontrola nie wysyła żądań do wdrożenia"
Write-Host "- ustalenia wymagają weryfikacji przez prowadzącego"

$repoName = Split-Path $RepoPath -Leaf
$toolsRoot = Split-Path $PSScriptRoot -Parent
$reportDir = Join-Path (Join-Path $toolsRoot "reports") $repoName

if (-not (Test-Path $reportDir)) {
    New-Item -ItemType Directory -Path $reportDir -Force | Out-Null
}

$reportPath = Join-Path $reportDir "_ATINS_PRECHECK_ZPWC.txt"

@(
    "ATINS ZPWC — kontrola statyczna"
    $atinsReportNotice
    "Repo: $RepoPath"
    "Branch: $branch"
    "HEAD: $head"
    ""
    if ($AiSdkReview) { "Wyniki kontroli statycznej (w tym Vercel AI SDK)" } else { "Wyniki kontroli statycznej" }
    ($Findings | Format-Table -Property $atinsReportColumns -AutoSize -Wrap | Out-String -Width 160)
    "Podsumowanie wyników"
    "PASS: $passCount | WARN: $warnCount | FAIL: $failCount | INFO: $infoCount"
    if ($notVerifiedCount -gt 0) { "NOT_VERIFIED: $notVerifiedCount" }
    if ($notApplicableCount -gt 0) { "NOT_APPLICABLE: $notApplicableCount" }
    ""
    $atinsReportLegend
) | Set-Content -Path $reportPath -Encoding UTF8

Write-Host ""
Write-Host "Raport: $reportPath"
