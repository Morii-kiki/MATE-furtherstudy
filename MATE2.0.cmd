@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title MATE 2.0
where node.exe >nul 2>&1
if errorlevel 1 (
  echo 需要安装 Node.js 24 后再启动。
  pause
  exit /b 1
)
if not exist "dist\index.html" (
  call npm.cmd run build
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
set "PORT=8792"
set "HOST=127.0.0.1"
set "DATA_DIR=%~dp0server\data"
echo MATE 2.0   http://127.0.0.1:8792/
node.exe scripts\openAcademy.mjs
if errorlevel 1 pause
