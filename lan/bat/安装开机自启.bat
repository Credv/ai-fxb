@echo off
chcp 65001 >nul
cd /d "%~dp0"
net session >nul 2>&1
if errorlevel 1 (
  echo 需要管理员权限:请右键本文件,选择「以管理员身份运行」。
  pause
  exit /b 1
)
if not exist "%~dp0late-server.exe" (
  echo 找不到 late-server.exe,请确认本 bat 与 late-server.exe 在同一个文件夹。
  pause
  exit /b 1
)
schtasks /Create /F /TN "LateListLAN" /SC ONSTART /RU SYSTEM /RL HIGHEST /TR "\"%~dp0late-server.exe\" --port 8080"
if errorlevel 1 (
  echo.
  echo 创建开机自启任务失败。
  pause
  exit /b 1
)
schtasks /Run /TN "LateListLAN" >nul 2>&1
echo.
echo 已安装开机自启:任务名 LateListLAN(开机即启动,不需登录桌面)。
echo 服务已立即启动;内网展示页:http://192.168.200.199:8080/late/
echo 本机管理页:http://127.0.0.1:8080/late/#admin
echo 查看/管理口令在服务目录的 config.json 里。
echo 注意:如果之前手动开过「启动服务.bat」的窗口,请先关掉它,否则 8080 端口会冲突。
pause
