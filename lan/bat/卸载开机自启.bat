@echo off
chcp 65001 >nul
net session >nul 2>&1
if errorlevel 1 (
  echo 需要管理员权限:请右键本文件,选择「以管理员身份运行」。
  pause
  exit /b 1
)
schtasks /End /TN "LateListLAN" >nul 2>&1
schtasks /Delete /TN "LateListLAN" /F
if errorlevel 1 (
  echo 没有找到开机自启任务 LateListLAN,或删除失败。
  pause
  exit /b 1
)
echo 已移除开机自启任务 LateListLAN,服务已停止。
pause
