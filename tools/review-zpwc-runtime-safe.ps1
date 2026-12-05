param(
    [Parameter(Mandatory = $true)]
    [string]$RepoPath,

    [Parameter(Mandatory = $false)]
    [string]$BaseUrl,

    [Parameter(Mandatory = $false)]
    [string]$Endpoint = "/api/service"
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

if (-not (Test-Path $RepoPath)) {
    throw "Nie znaleziono repozytorium: $RepoPath"
}

$Findings = @()

Write-Host ""
Write-Host "=== ATINS ZPWC — kontrola działania wdrożenia ==="
Write-Host "Repo: $RepoPath"

if ([string]::IsNullOrWhiteSpace($BaseUrl)) {
    Add-Finding `
        "ZPWC runtime" `
        "INFO" `
        "Nie podano BaseUrl" `
        "Pominięto weryfikację działania wdrożenia"
}
else {
    $base = $BaseUrl.TrimEnd("/")
    $endpointPath = "/" + $Endpoint.TrimStart("/")
    $url = $base + $endpointPath

    Write-Host "URL: $url"
    Write-Host ""

    try {
        $response = Invoke-WebRequest `
            -Uri $url `
            -Method GET `
            -TimeoutSec 15 `
            -MaximumRedirection 5 `
            -ErrorAction Stop

        $statusCode = [int]$response.StatusCode
        $contentType = [string]$response.Headers["Content-Type"]
        $body = [string]$response.Content

        if ($statusCode -ge 200 -and $statusCode -lt 300) {
            Add-Finding `
                "ZPWC runtime HTTP" `
                "PASS" `
                "Punkt końcowy zwrócił kod HTTP oznaczający powodzenie" `
                "HTTP $statusCode"
        }
        else {
            Add-Finding `
                "ZPWC runtime HTTP" `
                "FAIL" `
                "Punkt końcowy zwrócił kod HTTP spoza zakresu powodzenia" `
                "HTTP $statusCode"
        }

        if ($contentType -match "(?i)application/json") {
            Add-Finding `
                "ZPWC runtime content-type" `
                "PASS" `
                "Wykryto typ treści JSON" `
                $contentType
        }
        else {
            Add-Finding `
                "ZPWC runtime content-type" `
                "WARN" `
                "Odpowiedź nie deklaruje typu application/json" `
                $contentType
        }

        try {
            $null = $body | ConvertFrom-Json

            Add-Finding `
                "ZPWC runtime JSON" `
                "PASS" `
                "Treść odpowiedzi jest poprawnym JSON-em" `
                "Pomyślnie odczytano JSON"
        }
        catch {
            Add-Finding `
                "ZPWC runtime JSON" `
                "FAIL" `
                "Treść odpowiedzi nie jest poprawnym JSON-em" `
                "Szczegóły techniczne: $($_.Exception.Message)"
        }
    }
    catch {
        $status = $null

        if ($null -ne $_.Exception.Response) {
            try {
                $status = [int]$_.Exception.Response.StatusCode
            }
            catch {
                $status = $null
            }
        }

        if ($null -ne $status) {
            Add-Finding `
                "ZPWC runtime HTTP" `
                "FAIL" `
                "Żądanie do punktu końcowego zakończyło się błędem" `
                "HTTP $status"
        }
        else {
            Add-Finding `
                "ZPWC runtime network" `
                "FAIL" `
                "Nie udało się połączyć z punktem końcowym" `
                "Szczegóły techniczne: $($_.Exception.Message)"
        }
    }
}

Write-Host ""
$Findings | Format-Table -Property $atinsReportColumns -AutoSize -Wrap

$passCount = @($Findings | Where-Object Status -eq "PASS").Count
$warnCount = @($Findings | Where-Object Status -eq "WARN").Count
$failCount = @($Findings | Where-Object Status -eq "FAIL").Count
$infoCount = @($Findings | Where-Object Status -eq "INFO").Count

Write-Host ""
Write-Host "PASS: $passCount | WARN: $warnCount | FAIL: $failCount | INFO: $infoCount"
Write-Host ""
Write-Host "ZAKRES BEZPIECZNEJ KONTROLI"
Write-Host "- kontrola nie odczytuje sekretów studenta"
Write-Host "- kontrola nie nawiązuje bezpośredniego połączenia z bazą danych"
Write-Host "- żądanie jest wysyłane wyłącznie do wskazanego publicznego punktu końcowego"
Write-Host "- ustalenia wymagają weryfikacji przez prowadzącego"

$repoName = Split-Path $RepoPath -Leaf
$toolsRoot = Split-Path $PSScriptRoot -Parent
$reportDir = Join-Path (Join-Path $toolsRoot "reports") $repoName

if (-not (Test-Path $reportDir)) {
    New-Item -ItemType Directory -Path $reportDir -Force | Out-Null
}

$reportPath = Join-Path $reportDir "_ATINS_RUNTIME_REVIEW_ZPWC.txt"

@(
    "ATINS ZPWC — kontrola działania wdrożenia"
    $atinsReportNotice
    "Repo: $RepoPath"
    "BaseUrl: $BaseUrl"
    "Endpoint: $Endpoint"
    ""
    "Wyniki kontroli działania"
    ($Findings | Format-Table -Property $atinsReportColumns -AutoSize -Wrap | Out-String -Width 160)
    "Podsumowanie wyników"
    "PASS: $passCount | WARN: $warnCount | FAIL: $failCount | INFO: $infoCount"
    ""
    $atinsReportLegend
) | Set-Content -Path $reportPath -Encoding UTF8

Write-Host ""
Write-Host "Raport: $reportPath"
