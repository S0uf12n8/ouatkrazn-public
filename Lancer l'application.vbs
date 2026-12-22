' ============================================================
'  Lancer l'application / تشغيل التطبيق
'  Runs start.bat completely silently: no black terminal window
'  ever appears. This is the ONLY icon the end user needs.
' ============================================================

Dim shell, scriptDir
Set shell = CreateObject("WScript.Shell")

' Folder where this .vbs lives (so it works from any location).
scriptDir = Left(WScript.ScriptFullName, InStrRev(WScript.ScriptFullName, "\"))
shell.CurrentDirectory = scriptDir

' Run start.bat with window style 0 (hidden), do not wait for it to finish.
shell.Run """" & scriptDir & "start.bat""", 0, False

Set shell = Nothing
