# Install beside the private venv/ and windbg/ directories on donor.
# This is MCP stdio, not an interactive debugger; no session opens on startup.
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
& "$root\venv\Scripts\python.exe" -m mcp_windbg `
  --cdb-path "$root\windbg\amd64\cdb.exe" `
  --kd-path "$root\windbg\amd64\kd.exe" `
  --symbols-path "SRV*$root\symbols*https://msdl.microsoft.com/download/symbols"
exit $LASTEXITCODE
