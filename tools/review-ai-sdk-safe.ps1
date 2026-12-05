param(
    [Parameter(Mandatory = $true)]
    [string]$RepoPath,

    [Parameter(Mandatory = $true)]
    [ValidateSet("TB","ZPWC")]
    [string]$Profile
)

$ErrorActionPreference = "Stop"

function Finding {
    param(
        [string]$Area,
        [string]$Status,
        [string]$Observation,
        [string]$Evidence
    )

    [PSCustomObject]@{
        Area        = $Area
        Status      = $Status
        Observation = $Observation
        Evidence    = $Evidence
    }
}

$head = git -C $RepoPath rev-parse HEAD

if ($LASTEXITCODE -ne 0) {
    throw "Nie można ustalić HEAD repozytorium."
}

$tracked = @(git -C $RepoPath ls-tree -r --name-only $head)

function Read-GitText {
    param([string]$RelativePath)

    if ($RelativePath -notin $tracked) {
        return ""
    }

    $value = git -C $RepoPath show "${head}:$RelativePath"

    if ($LASTEXITCODE -ne 0) {
        return ""
    }

    return ($value -join "`n")
}

Finding "AI SDK profile" "INFO" "$Profile — profil kontroli Vercel AI SDK" "HEAD=$head"

$packageText = Read-GitText "package.json"
$dependencies = @()

if ($packageText) {
    try {
        $package = $packageText | ConvertFrom-Json

        foreach ($section in @("dependencies","devDependencies")) {
            if ($null -ne $package.$section) {
                $dependencies += @(
                    $package.$section.PSObject.Properties.Name
                )
            }
        }

        if ($dependencies -contains "ai") {
            Finding "AI SDK" "PASS" "Zadeklarowano zależność ai w package.json" "STATIC_VERIFIED"
        }
        else {
            Finding "AI SDK" "WARN" "Nie wykryto deklaracji zależności ai" "Sprawdź ręcznie zależności"
        }

        $providers = @(
            $dependencies | Where-Object { $_ -match "^@ai-sdk/" }
        )

        if ($providers.Count -gt 0) {
            Finding "AI provider" "INFO" "Wykryto zależność z przestrzeni nazw @ai-sdk/" "STATIC_HEURISTIC"
        }
        else {
            Finding "AI provider" "WARN" "Nie wykryto wskaźnika adaptera dostawcy" "Sprawdź ręcznie zależności"
        }
    }
    catch {
        Finding "package.json" "FAIL" "Nie można odczytać package.json jako JSON" "STATIC_CHECK"
    }
}
else {
    Finding "package.json" "FAIL" "Brakuje głównego pliku package.json" "STATIC_CHECK"
}

$sourceFiles = @(
    $tracked | Where-Object {
        $_ -match "\.(js|mjs|cjs|ts|tsx)$" -and
        $_ -notmatch "(^|/)(tools|node_modules|tests|dist|build)/"
    }
)

$source = ""

foreach ($file in $sourceFiles) {
    $source += "`n" + (Read-GitText $file)
}

$checks = @(
    @{
        Area = "AI invocation"
        Label = "wywołanie funkcji Vercel AI SDK"
        Pattern = "\b(generateText|streamText|generateObject|streamObject)\s*\("
    },
    @{
        Area = "Timeout"
        Label = "limit czasu"
        Pattern = "\b(timeout|AbortController|AbortSignal)\b"
    },
    @{
        Area = "Retry"
        Label = "ponawianie prób"
        Pattern = "\b(maxRetries|retry|retries)\b"
    },
    @{
        Area = "Fallback"
        Label = "mechanizm zastępczy"
        Pattern = "\b(fallback|mock|AI_MOCK_MODE)\b"
    },
    @{
        Area = "Error handling"
        Label = "obsługa błędów"
        Pattern = "\bcatch\b"
    }
)

foreach ($check in $checks) {
    if ($source -match $check.Pattern) {
        Finding $check.Area "INFO" "Wykryto wskaźnik w kodzie: $($check.Label)" "STATIC_HEURISTIC"
    }
    else {
        Finding $check.Area "WARN" "Nie wykryto wskaźnika w kodzie: $($check.Label)" "Sprawdź ręcznie implementację"
    }
}

if ($Profile -eq "TB") {
    Finding "AI SDK scope" "NOT_APPLICABLE" "Poza zakresem lokalnego etapu S5" "NOT_APPLICABLE"
}
else {
    Finding "AI SDK scope" "NOT_VERIFIED" "Wdrożenie chmurowe wymaga osobnych dowodów" "NOT_VERIFIED"
}

Finding "HTTP runtime" "NOT_VERIFIED" "Nie wysyłano żądań HTTP" "NOT_VERIFIED"
Finding "External AI runtime" "NOT_VERIFIED" "Nie wywoływano modeli AI" "NOT_VERIFIED"
Finding "Assessment" "INFO" "Wymagana weryfikacja przez prowadzącego" "HITL"
