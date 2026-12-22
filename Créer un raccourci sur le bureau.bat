@echo off
rem ============================================================
rem  Creates a Desktop shortcut named "Association Watkrazen"
rem  that launches the app silently (via the .vbs) using the
rem  association logo as its icon.
rem  Run this ONCE on the target PC after copying the folder.
rem  It uses %~dp0, so it works from wherever the folder lives.
rem ============================================================

set "TARGET=%~dp0Lancer l'application.vbs"
set "ICON=%~dp0app.ico"

powershell -NoProfile -Command ^
  "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Desktop')+'\Association Watkrazen.lnk');" ^
  "$s.TargetPath='%TARGET%';" ^
  "$s.WorkingDirectory='%~dp0';" ^
  "$s.IconLocation='%ICON%';" ^
  "$s.Description='Association Watkrazen - Gestion de l eau';" ^
  "$s.Save()"

echo.
echo Raccourci cree sur le bureau : "Association Watkrazen"
echo.
pause
