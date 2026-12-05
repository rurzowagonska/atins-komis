[CmdletBinding()]
param(
    [Parameter(Mandatory = $true, Position = 0)]
    [ValidatePattern('\A[1-9][0-9]{0,19}\z')]
    [string]$RunId,

    [switch]$NoOpen
)

$ErrorActionPreference = 'Stop'
$repository = 'ATINS-Labs/atins-komis-template'
$gh = Get-Command 'gh.exe' -CommandType Application -ErrorAction Stop | Select-Object -First 1

$localAppData = [Environment]::GetFolderPath('LocalApplicationData')
if (-not $localAppData) {
    throw 'LocalApplicationData is unavailable.'
}
$reportRoot = Join-Path $localAppData 'ATINS\PrecheckReports'
$directory = [IO.DirectoryInfo]::new($reportRoot)
while ($null -ne $directory) {
    if (Test-Path -LiteralPath $directory.FullName) {
        $item = Get-Item -LiteralPath $directory.FullName -Force
        if (-not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
            (Test-Path -LiteralPath (Join-Path $directory.FullName '.git'))) {
            throw 'The report directory must be outside Git worktrees and directory links.'
        }
    }
    $directory = $directory.Parent
}

$runDirectory = Join-Path $reportRoot ('{0}-{1}' -f $RunId, [Guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($runDirectory)
& $gh.Source run download $RunId --repo $repository --name 'atins-precheck-report' --dir $runDirectory
if ($LASTEXITCODE -ne 0) {
    throw 'Artifact download failed. Check GitHub CLI access, the Run ID and artifact retention.'
}

$cmsPath = Join-Path $runDirectory 'atins-precheck-report.cms'
$artifact = Get-Item -LiteralPath $cmsPath -Force -ErrorAction SilentlyContinue
if ($null -eq $artifact -or $artifact.PSIsContainer -or $artifact.Length -le 0 -or
    ($artifact.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
    throw 'The expected CMS file is missing or invalid.'
}

try {
    $report = Unprotect-CmsMessage -LiteralPath $cmsPath -ErrorAction Stop
} catch {
    throw 'CMS decryption failed. Check that the existing recipient certificate and private key are available to this Windows account.'
}
if ([string]::IsNullOrWhiteSpace($report)) {
    throw 'The decrypted report is empty.'
}

$reportPath = Join-Path $runDirectory 'atins-precheck-report.txt'
if (Test-Path -LiteralPath $reportPath) {
    throw 'The report destination already exists.'
}
[IO.File]::WriteAllText($reportPath, $report.TrimStart([char]0xFEFF), [Text.UTF8Encoding]::new($true))
Write-Output $reportPath

if (-not $NoOpen) {
    $editor = Get-Command 'notepad++.exe' -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($editor) {
        $editorPath = $editor.Source
    } else {
        $editorPath = @($env:ProgramW6432, $env:ProgramFiles, ${env:ProgramFiles(x86)}) |
            Where-Object { $_ } | ForEach-Object { Join-Path $_ 'Notepad++\notepad++.exe' } |
            Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
    }
    if (-not $editorPath) {
        Write-Warning 'Notepad++ was not found. Open the saved report from the path above.'
    } else {
        Start-Process -FilePath $editorPath -ArgumentList ('"{0}"' -f $reportPath)
    }
}
