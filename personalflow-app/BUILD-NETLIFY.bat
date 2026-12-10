@echo off
setlocal
cd /d "%~dp0"

echo ==============================================
echo       PERSONALFLOW - BUILD CHO NETLIFY
echo ==============================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo Chua tim thay Node.js. Cai Node.js LTS tai https://nodejs.org/
  start "" "https://nodejs.org/"
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Dang cai cac thu vien can thiet...
  call npm install
  if errorlevel 1 goto failed
)

echo.
echo [1/2] Dang kiem tra TypeScript...
call npm run typecheck
if errorlevel 1 goto failed

echo.
echo [2/2] Dang tao ban build tinh...
call npm run build
if errorlevel 1 goto failed

if not exist "dist\index.html" goto failed

echo.
echo BUILD THANH CONG!
echo Thu muc can keo tha len Netlify la:
echo %CD%\dist
echo.
start "" explorer "%CD%\dist"
echo Hay keo tha thu muc dist vao https://app.netlify.com/drop
echo.
pause
exit /b 0

:failed
echo.
echo BUILD CHUA THANH CONG.
echo Hay chup anh hoac sao chep noi dung loi de duoc ho tro.
echo Khong dua thu muc dist len Netlify neu chua build thanh cong.
pause
exit /b 1
