Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class PW {
  [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll")] public static extern int SetWindowLong(IntPtr h, int i, int v);
  [DllImport("user32.dll")] public static extern bool SetLayeredWindowAttributes(IntPtr h, uint key, byte alpha, uint flags);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(POINT p);
  [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int vKey);
  public struct RECT { public int L, T, R, B; }
  public struct POINT { public int X, Y; }
}
"@
$GWL_EXSTYLE = -20; $WS_EX_LAYERED = 0x80000; $LWA_COLORKEY = 1
$SWP = 0x0001 -bor 0x0002 -bor 0x0004 -bor 0x0010  # NOSIZE|NOMOVE? keep NOSIZE, NOZORDER, NOACTIVATE -> use 0x0001(no size? ) 
# SWP_NOSIZE=1, SWP_NOMOVE=2, SWP_NOZORDER=4, SWP_NOACTIVATE=0x10
$SWP_MOVE = 0x0001 -bor 0x0004 -bor 0x0010
$hwnd = [IntPtr]::Zero
while ($hwnd -eq [IntPtr]::Zero) {
  $p = Get-Process msedge -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle -like '*Motorola Timeport*' } | Select-Object -First 1
  if ($p) { $hwnd = $p.MainWindowHandle }
  if ($hwnd -eq [IntPtr]::Zero) { Start-Sleep -Milliseconds 500 }
}
$ex = [PW]::GetWindowLong($hwnd, $GWL_EXSTYLE)
[PW]::SetWindowLong($hwnd, $GWL_EXSTYLE, ($ex -bor $WS_EX_LAYERED)) | Out-Null
[PW]::SetLayeredWindowAttributes($hwnd, 0x00FF00FF, 0, $LWA_COLORKEY) | Out-Null
$dragging = $false; $ox = 0; $oy = 0
while ($true) {
  if (-not (Get-Process -Id (Get-Process -Id $PID).Id -ErrorAction SilentlyContinue)) { break }
  Start-Sleep -Milliseconds 12
  $p2 = Get-Process msedge -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -eq $hwnd }
  if (-not $p2) { break }
  $down = ([PW]::GetAsyncKeyState(1) -band 0x8000) -ne 0
  $r = New-Object PW+RECT
  [PW]::GetWindowRect($hwnd, [ref]$r) | Out-Null
  $c = [System.Windows.Forms.Cursor]::Position
  if (-not $dragging) {
    if ($down -and $c.X -ge $r.L -and $c.X -le $r.R -and $c.Y -ge $r.T -and $c.Y -le $r.B) {
      $pt = New-Object PW+POINT; $pt.X = $c.X; $pt.Y = $c.Y
      $under = [PW]::WindowFromPoint($pt)
      if ($under -ne $hwnd) { $dragging = $true; $ox = $c.X - $r.L; $oy = $c.Y - $r.T }
    }
  } else {
    if (-not $down) { $dragging = $false }
    else { [PW]::SetWindowPos($hwnd, [IntPtr]::Zero, ($c.X - $ox), ($c.Y - $oy), 0, 0, $SWP_MOVE) | Out-Null }
  }
}
