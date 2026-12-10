@echo off
setlocal
cd /d "%~dp0"
docker compose version >nul 2>&1 || (echo Install Docker Desktop with Docker Compose, then run this file again. & pause & exit /b 1)
docker info >nul 2>&1 || (echo Start Docker Desktop, wait for the engine, then run this file again. & pause & exit /b 1)
docker compose -f compose.portable.yaml up --build -d --wait --wait-timeout 120 || (pause & exit /b 1)
for /f "tokens=*" %%i in ('docker compose -f compose.portable.yaml port app 4233') do start "" "http://%%i"
