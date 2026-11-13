# Read tables through documented Windows APIs; never evaluate ACPI methods.
param([Parameter(Mandatory=$true)][string]$OutputDirectory)
$ErrorActionPreference = 'Stop'
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class DonorFirmwareTables {
    [DllImport("kernel32.dll", SetLastError=true)]
    public static extern uint EnumSystemFirmwareTables(uint provider, byte[] buffer, uint size);
    [DllImport("kernel32.dll", SetLastError=true)]
    public static extern uint GetSystemFirmwareTable(uint provider, uint id, byte[] buffer, uint size);
}
'@
$provider=[uint32]0x41435049
New-Item -ItemType Directory -Path $OutputDirectory -ErrorAction Stop | Out-Null
$size=[DonorFirmwareTables]::EnumSystemFirmwareTables($provider,$null,0)
if ($size -eq 0) { throw "Firmware enumeration failed: $([Runtime.InteropServices.Marshal]::GetLastWin32Error())" }
$ids=New-Object byte[] $size
$actual=[DonorFirmwareTables]::EnumSystemFirmwareTables($provider,$ids,$size)
if ($actual -ne $size) { throw 'Firmware enumeration size changed' }
$inventory=@()
for ($i=0; $i -lt $size; $i+=4) { $inventory += [Text.Encoding]::ASCII.GetString($ids,$i,4) }
$inventory | ConvertTo-Json | Set-Content -Encoding UTF8 (Join-Path $OutputDirectory 'inventory.json')
# The API returns only the first table for duplicate signatures. Preserve the
# inventory to expose this limit. Never copy the MSDM Windows product-key table.
foreach ($name in @('DSDT','SSDT')) {
    $id=[BitConverter]::ToUInt32([Text.Encoding]::ASCII.GetBytes($name),0)
    $n=[DonorFirmwareTables]::GetSystemFirmwareTable($provider,$id,$null,0)
    if ($n -eq 0) {
        "Unavailable $name : Win32 $([Runtime.InteropServices.Marshal]::GetLastWin32Error())"
        continue
    }
    $bytes=New-Object byte[] $n
    $read=[DonorFirmwareTables]::GetSystemFirmwareTable($provider,$id,$bytes,$n)
    if ($read -ne $n) { throw "Firmware table $name size changed" }
    [IO.File]::WriteAllBytes((Join-Path $OutputDirectory "$name.dat"),$bytes)
}
Get-ChildItem $OutputDirectory -File | Get-FileHash -Algorithm SHA256 | ConvertTo-Json
