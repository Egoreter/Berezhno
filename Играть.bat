@echo off
chcp 65001 >nul
title Бережливый кабинет
cd /d "%~dp0"

rem Есть Node.js — собираем свежую версию. Нет — открываем уже собранную.
where npm >nul 2>nul
if errorlevel 1 goto open

if not exist node_modules (
  echo Первый запуск: ставлю зависимости, это пара минут...
  call npm install --no-audit --no-fund
  if errorlevel 1 goto fail
)
echo Собираю игру...
call npm run build --silent
if errorlevel 1 goto fail

:open
if not exist "dist\index.html" (
  echo Игра ещё не собрана, а Node.js не найден.
  echo Установите Node.js с https://nodejs.org и запустите этот файл снова.
  pause
  exit /b 1
)
start "" "dist\index.html"
exit /b 0

:fail
echo.
echo Не получилось собрать игру — подробности выше.
pause
exit /b 1
