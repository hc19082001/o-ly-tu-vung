@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "PY=py -3"
py -3 --version >nul 2>&1 || set "PY=python"
%PY% -c "import sys; sys.exit(sys.version_info < (3, 10))" >nul 2>&1
if errorlevel 1 (
  echo Chua co Python 3.10 tro len. Hay cai tu https://www.python.org/downloads/ roi mo lai file nay.
  pause
  exit /b 1
)
if not exist ".venv\Scripts\python.exe" %PY% -m venv .venv
if errorlevel 1 goto loi
".venv\Scripts\python.exe" -m pip install --disable-pip-version-check -q -r requirements.txt
if errorlevel 1 goto loi
".venv\Scripts\python.exe" may_tim_anh.py
pause
exit /b 0
:loi
echo Cai dat khong thanh cong. Kiem tra mang roi mo lai file nay.
pause
exit /b 1
