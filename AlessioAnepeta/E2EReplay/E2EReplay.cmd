@echo off
rem E2EReplay: doppio clic = menu guidato. Con argomenti: E2EReplay.cmd campagna -Solo quilljs/quill -Versioni 5
rem Apre PowerShell senza modificare i criteri di esecuzione del sistema (vale solo per questo avvio).
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0E2EReplay.ps1" %*
if "%~1"=="" (
  echo.
  pause
)
