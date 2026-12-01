@echo off
setlocal
cd /d "%~dp0"
title EduSearch - Spark CMD
if not exist "EduSearch_CMD.py" goto missing
if not exist "src\build.py" goto missing
if not exist "src\retrieval.py" goto missing
for /d %%J in ("%ProgramFiles%\Eclipse Adoptium\jdk-17*") do if exist "%%~fJ\bin\java.exe" set "JAVA_HOME=%%~fJ"
if defined JAVA_HOME if exist "%JAVA_HOME%\bin\java.exe" set "PATH=%JAVA_HOME%\bin;%PATH%"
set "PY=python"
if exist ".venv\Scripts\python.exe" (
    ".venv\Scripts\python.exe" -c "import pyspark" >nul 2>&1
    if not errorlevel 1 set "PY=.venv\Scripts\python.exe"
)
"%PY%" -c "import pyspark" >nul 2>&1
if errorlevel 1 goto nopy
"%PY%" -u "EduSearch_CMD.py" %*
set "RC=%ERRORLEVEL%"
if not "%RC%"=="0" echo EduSearch exited with error %RC%.
pause
exit /b %RC%
:missing
echo ERROR: Extract the entire EduSearch project before running this launcher.
pause
exit /b 1
:nopy
echo ERROR: PySpark is not installed in the selected Python environment.
echo Install the requirements using the instructions in README.md.
pause
exit /b 1
