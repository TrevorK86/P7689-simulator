@echo off
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$l = Get-NetTCPConnection -State Listen -LocalPort 8792 -ErrorAction SilentlyContinue; if (-not $l) { Start-Process -WindowStyle Hidden -FilePath 'C:\Program Files\nodejs\node.exe' -ArgumentList 'serve.cjs','8792' -WorkingDirectory (Get-Location).Path; Start-Sleep -Milliseconds 600 }; Start-Process -FilePath 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' -ArgumentList '--app=http://127.0.0.1:8792/index.html?no=2','--window-size=430,1080'"
