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
rem Rebuild when the frontend changes, including after a pull or branch switch.
node.exe -e "const fs=require('node:fs'); const built=fs.statSync('dist/index.html',{throwIfNoEntry:false})?.mtimeMs; const changed=p=>{const s=fs.statSync(p);return s.mtimeMs>built || (s.isDirectory() && fs.readdirSync(p).some(f=>changed(p+'/'+f)))}; if(!built || ['src','public','index.html','vite.config.ts','package.json','package-lock.json'].some(changed)) process.exitCode=1"
if errorlevel 1 (
  echo 检测到网页有更新，正在重新构建，请稍候...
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
