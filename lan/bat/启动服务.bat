@echo off
chcp 65001 >nul
cd /d "%~dp0"
title 迟到名单内网服务(关闭此窗口即停止)
if not exist "%~dp0late-server.exe" (
  echo 找不到 late-server.exe,请确认本 bat 与 late-server.exe 在同一个文件夹。
  pause
  exit /b 1
)
echo 正在启动迟到名单内网服务(端口 8080)...
echo 内网展示页:http://192.168.200.199:8080/late/
echo 本机管理页:http://127.0.0.1:8080/late/#admin
echo.
"%~dp0late-server.exe" --port 8080
echo.
echo 服务已停止。
pause
