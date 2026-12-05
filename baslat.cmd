@echo off
chcp 65001 >nul
setlocal
title MasaRPg - Gelistirme Sunucusu
cd /d "%~dp0"

echo ============================================
echo   MasaRPg baslatiliyor...
echo   Klasor: %CD%
echo ============================================
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo [HATA] Node.js bulunamadi. https://nodejs.org adresinden kurun.
  echo.
  pause
  exit /b 1
)

if not exist "node_modules\vite" (
  echo [BILGI] Bagimliliklar eksik, kuruluyor... ilk seferde 1-2 dakika surer.
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo [BILGI] Tekrar deneniyor: --legacy-peer-deps
    call npm install --legacy-peer-deps --no-audit --no-fund
  )
  if errorlevel 1 (
    echo.
    echo [HATA] npm install basarisiz oldu.
    pause
    exit /b 1
  )
)

echo [BILGI] Sunucu baslatiliyor: http://localhost:3000
echo [BILGI] Tarayici 6 saniye icinde acilacak. Kapatmak icin bu pencerede Ctrl+C.
echo.

start "" powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 6; Start-Process 'http://localhost:3000'"

call npm run dev

echo.
echo [BILGI] Sunucu durdu.
pause
endlocal
