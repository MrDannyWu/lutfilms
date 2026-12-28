@echo off
chcp 65001 >nul
title LUTFILMS · 潜影台 Windows 一键打包系统 (绿色版 + 单文件安装包)
cd /d "%~dp0"

echo ================================================================
echo   LUTFILMS · 潜影台 — Windows 桌面端一键打包向导 (Apache-2.0 开源版)
echo ================================================================
echo.
echo 正在构建便携包与 Windows 单文件安装程序...
where pwsh >nul 2>nul
if %errorlevel%==0 (
    pwsh -NoProfile -ExecutionPolicy Bypass -File "%~dp0packaging\build_windows.ps1" -BuildInstaller
) else (
    powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0packaging\build_windows.ps1" -BuildInstaller
)

if %errorlevel% neq 0 (
    echo.
    echo [ERROR] 打包过程中出现异常，请检查上方输出信息。
    pause
    exit /b 1
)

echo.
echo [OK] 打包全部完成！输出目录：%cd%\dist
echo   - 免安装绿色版 : dist\LUTFILMS\LUTFILMS.exe
echo   - 单文件安装包 : dist\LUTFILMS_Setup_v*_x64.exe
echo   - 官网更新清单 : dist\latest.json
pause
