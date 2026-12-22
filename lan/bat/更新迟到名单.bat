@echo off
chcp 65001 >nul
cd /d "%~dp0"
title 更新今日迟到名单
curl -s -m 2 -o nul http://127.0.0.1:8080/late/
if not errorlevel 1 goto :open
echo 服务尚未运行,正在后台启动...
if not exist "%~dp0late-server.exe" (
  echo 找不到 late-server.exe,请确认本 bat 与 late-server.exe 在同一个文件夹。
  pause
  exit /b 1
)
start "" /min "%~dp0late-server.exe" --port 8080
for /L %%i in (1,1,15) do (
  curl -s -m 1 -o nul http://127.0.0.1:8080/late/
  if not errorlevel 1 goto :open
  ping -n 2 127.0.0.1 >nul
)
echo 服务启动超时,请双击「启动服务.bat」查看提示。
pause
exit /b 1
:open
start "" "http://127.0.0.1:8080/late/#admin"
exit /b 0
