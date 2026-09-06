param([Parameter(Mandatory=$true)][string]$Source,[Parameter(Mandatory=$true)][string]$Gitleaks,[Parameter(Mandatory=$true)][string]$Trufflehog)
$ErrorActionPreference='Stop'
$scanRoot=(Resolve-Path -LiteralPath $Source).Path
$scanReport=Join-Path ([IO.Path]::GetTempPath()) ('nofm-scan-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $scanReport | Out-Null
$ErrorActionPreference='Continue'
& $Gitleaks dir $scanRoot --redact --no-banner --report-format json --report-path (Join-Path $scanReport 'gitleaks.json') *> (Join-Path $scanReport 'gitleaks.log')
$gitleaksExit=$LASTEXITCODE
& $Trufflehog filesystem $scanRoot --no-verification --no-update --json --fail > (Join-Path $scanReport 'trufflehog.jsonl') 2> (Join-Path $scanReport 'trufflehog.log')
$trufflehogExit=$LASTEXITCODE
$ErrorActionPreference='Stop'
Write-Output "Gitleaks exit=$gitleaksExit; TruffleHog exit=$trufflehogExit. Raw reports remain outside the release tree."
if(Test-Path (Join-Path $scanReport 'gitleaks.json')) {
 $matches=Get-Content -Raw (Join-Path $scanReport 'gitleaks.json') | ConvertFrom-Json
 foreach($item in $matches){Write-Output ([pscustomobject]@{Scanner='Gitleaks';Category=$item.RuleID;File=$item.File;Line=$item.StartLine}|ConvertTo-Json -Compress)}
}
foreach($line in (Get-Content (Join-Path $scanReport 'trufflehog.jsonl'))){if($line){$item=$line|ConvertFrom-Json;Write-Output ([pscustomobject]@{Scanner='TruffleHog';Category=$item.DetectorName;File=$item.SourceMetadata.Data.Filesystem.file;Line=$item.SourceMetadata.Data.Filesystem.line}|ConvertTo-Json -Compress)}}
if($gitleaksExit -ne 0 -or $trufflehogExit -ne 0){exit 1}
