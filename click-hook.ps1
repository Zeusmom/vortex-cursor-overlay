$ErrorActionPreference = 'Stop'
Add-Type -Namespace Vortex -Name Keys -MemberDefinition @'
[DllImport("user32.dll")] public static extern short GetAsyncKeyState(int vKey);
'@
$prev = $false
while ($true) {
  $down = ([Vortex.Keys]::GetAsyncKeyState(0x01) -band 0x8000) -ne 0
  if ($down -and -not $prev) { [Console]::Out.WriteLine('down'); [Console]::Out.Flush() }
  $prev = $down
  Start-Sleep -Milliseconds 10
}
