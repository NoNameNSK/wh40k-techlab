$project = Split-Path -Parent $PSScriptRoot
$local = Join-Path $project '.openclaw-local'
$runtime = Join-Path $local 'runtime/node_modules/node/bin/node.exe'
$cli = Join-Path $local 'cli/node_modules/openclaw/openclaw.mjs'

if (!(Test-Path -LiteralPath $runtime) -or !(Test-Path -LiteralPath $cli)) {
    throw 'Project-local Node.js or OpenClaw is missing. See README.md.'
}

$previousState = $env:OPENCLAW_STATE_DIR
$previousConfig = $env:OPENCLAW_CONFIG_PATH
$previousPath = $env:Path
Push-Location -LiteralPath $project
try {
    $env:OPENCLAW_STATE_DIR = Join-Path $local 'state'
    $env:OPENCLAW_CONFIG_PATH = Join-Path $env:OPENCLAW_STATE_DIR 'openclaw.json'
    $env:Path = "$(Split-Path -Parent $runtime);$previousPath"
    if (!(Test-Path -LiteralPath $env:OPENCLAW_CONFIG_PATH)) {
        New-Item -ItemType Directory -Path $env:OPENCLAW_STATE_DIR -Force | Out-Null
        $bytes = New-Object byte[] 32
        $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
        try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
        $config = @{
            agents = @{ defaults = @{
                workspace = $project
                skipBootstrap = $true
                model = @{ primary = 'openrouter/auto' }
            } }
            tools = @{ profile = 'coding'; fs = @{ workspaceOnly = $true } }
            gateway = @{
                mode = 'local'
                bind = 'loopback'
                port = 18849
                auth = @{ mode = 'token'; token = [Convert]::ToBase64String($bytes) }
            }
        } | ConvertTo-Json -Depth 8
        [IO.File]::WriteAllText($env:OPENCLAW_CONFIG_PATH, $config)
    }
    & $runtime $cli @args
    exit $LASTEXITCODE
} finally {
    $env:OPENCLAW_STATE_DIR = $previousState
    $env:OPENCLAW_CONFIG_PATH = $previousConfig
    $env:Path = $previousPath
    Pop-Location
}
