param([switch]$NoBrowser, [switch]$CheckOnly)
$ErrorActionPreference = 'Stop'
$previousLocation = Get-Location
$runRoot = $PSScriptRoot
$mappedDrive = $null
$runtime = $null
$pg = $null
$node = $null
$data = 'data/.native-state'
$cluster = Join-Path $data 'postgres'
$port = if ($env:TECHLAB_PORT) { [int]$env:TECHLAB_PORT } else { 4233 }
$pgPort = if ($env:TECHLAB_PG_PORT) { [int]$env:TECHLAB_PG_PORT } else { 55432 }
$address = "http://127.0.0.1:$port"
$postgres = $null
$server = $null

function Run-Checked($exe, $arguments) {
    & $exe @arguments
    if ($LASTEXITCODE -ne 0) { throw "Failed to run $exe (exit $LASTEXITCODE)." }
}

try {
    if ($runRoot -match '[^\x20-\x7e]') {
        $drive = 90..68 | ForEach-Object { [string][char]$_ + ':' } | Where-Object { -not (Test-Path "$_\") } | Select-Object -First 1
        if (-not $drive) { throw 'No free drive letter for the portable PostgreSQL path.' }
        Run-Checked 'subst.exe' @($drive, $runRoot)
        $mappedDrive = $drive
        $runRoot = "$mappedDrive\"
    }
    Set-Location -LiteralPath $runRoot
    $runtime = Join-Path $runRoot 'runtime'
    $node = Join-Path $runtime 'node.exe'
    $pg = Join-Path $runtime 'postgres\bin'
    $scope = Join-Path $PSScriptRoot 'node_modules\@techlab'
    New-Item -ItemType Directory -Force -Path $scope | Out-Null
    $protocolLink = Join-Path $scope 'protocol'
    $protocol = Join-Path $PSScriptRoot 'packages\protocol'
    $link = Get-Item -LiteralPath $protocolLink -Force -ErrorAction SilentlyContinue
    if ($link -and $link.LinkType -ne 'Junction') { throw 'The portable protocol link is occupied by a regular folder.' }
    if ($link -and $link.Target -notcontains $protocol) { [IO.Directory]::Delete($protocolLink); $link = $null }
    if (-not $link) { New-Item -ItemType Junction -Path $protocolLink -Target $protocol | Out-Null }
    $env:PORT = $port.ToString()
    $env:HOST = '127.0.0.1'
    $env:PATH = "$runtime;$env:PATH"
    New-Item -ItemType Directory -Force -Path $data | Out-Null
    $passwordFile = Join-Path $data 'database-password'
    if (-not (Test-Path -LiteralPath (Join-Path $cluster 'PG_VERSION'))) {
        $password = [Guid]::NewGuid().ToString('N') + [Guid]::NewGuid().ToString('N')
        Set-Content -LiteralPath $passwordFile -Value $password -Encoding Ascii
        Run-Checked (Join-Path $pg 'initdb.exe') @('-D', $cluster, '-U', 'techlab', '--auth=scram-sha-256', '--encoding=UTF8', '--locale=C', "--pwfile=$passwordFile")
    }
    $password = (Get-Content -LiteralPath $passwordFile -Raw).Trim()
    $pgctl = Join-Path $pg 'pg_ctl.exe'
    & $pgctl status -D $cluster | Out-Null
    if ($LASTEXITCODE -ne 0) {
        $postgres = Start-Process -FilePath (Join-Path $pg 'postgres.exe') -WorkingDirectory $runRoot `
            -ArgumentList @('-D', $cluster, '-h', '127.0.0.1', '-p', $pgPort.ToString()) `
            -RedirectStandardError (Join-Path $data 'postgres.log') -WindowStyle Hidden -PassThru
        for ($attempt = 0; $attempt -lt 60; $attempt++) {
            if ($postgres.HasExited) { throw "PostgreSQL could not start. See $data/postgres.log." }
            & (Join-Path $pg 'pg_isready.exe') -q -h 127.0.0.1 -p $pgPort
            if ($LASTEXITCODE -eq 0) { break }
            Start-Sleep -Milliseconds 500
        }
        if ($attempt -eq 60) { throw "PostgreSQL did not respond on port $pgPort." }
    }
    $env:PGPASSWORD = $password
    "SELECT 'CREATE DATABASE techlab' WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'techlab')\gexec" |
        & (Join-Path $pg 'psql.exe') -X -h 127.0.0.1 -p $pgPort -U techlab -d postgres -v ON_ERROR_STOP=1 -qAt
    if ($LASTEXITCODE -ne 0) { throw 'Could not prepare the NadvalCyberFly database.' }
    $env:DATABASE_URL = "postgres://techlab:$password@127.0.0.1:$pgPort/techlab"
    Remove-Item Env:PGPASSWORD
    $server = Start-Process -FilePath $node -WorkingDirectory $runRoot -ArgumentList @('--env-file=data/armageddon.env', '--env-file-if-exists=.env', 'apps/server/main.ts') -NoNewWindow -PassThru
    for ($attempt = 0; $attempt -lt 60; $attempt++) {
        if ($server.HasExited) { throw "NadvalCyberFly exited with code $($server.ExitCode)." }
        try {
            if ((Invoke-RestMethod "$address/api/health" -TimeoutSec 1).status -eq 'ok') { break }
        } catch {}
        Start-Sleep -Milliseconds 500
    }
    if ($attempt -eq 60) { throw "NadvalCyberFly did not respond at $address." }
    Write-Host "NadvalCyberFly: $address"
    if ($CheckOnly) {
        $room = Invoke-RestMethod "$address/api/create" -Method Post -ContentType 'application/json' -Body '{}'
        if (-not $room.code) { throw 'NadvalCyberFly could not create a room.' }
        return
    }
    if (-not $NoBrowser) { Start-Process $address }
    while (-not $server.WaitForExit(500)) {}
    if ($server.ExitCode -ne 0) { throw "NadvalCyberFly exited with code $($server.ExitCode)." }
} finally {
    if ($server -and -not $server.HasExited) { $server.Kill(); $server.WaitForExit() }
    if ($postgres -and -not $postgres.HasExited) { & $pgctl stop -w -m fast -D $cluster | Out-Null }
    Set-Location -LiteralPath $previousLocation.Path
    if ($mappedDrive) { & subst.exe $mappedDrive /d }
}
