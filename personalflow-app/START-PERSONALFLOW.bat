@echo off
setlocal
cd /d "%~dp0"

echo ==============================================
echo          PERSONALFLOW - KHOI DONG APP
echo ==============================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo Chua tim thay Node.js.
  echo Hay cai Node.js LTS tai https://nodejs.org/ roi mo lai file nay.
  start "" "https://nodejs.org/"
  pause
  exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
  echo Chua tim thay npm. Hay cai lai Node.js LTS.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Dang cai cac thu vien can thiet. Can Internet trong lan dau...
  call npm install
  if errorlevel 1 (
    echo.
    echo Cai thu vien that bai. Hay kiem tra ket noi Internet va thu lai.
    pause
    exit /b 1
  )
)

echo.
echo Dang khoi dong PersonalFlow...
echo Khi Vite hien dia chi localhost, hay mo dia chi do trong trinh duyet.
echo Nhan Ctrl+C trong cua so nay de dung ung dung.
echo.
call npm run dev
pause
