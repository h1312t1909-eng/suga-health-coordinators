@echo off
title suga.health Care Coordinator Hub
cd /d "C:\PROJECTS\suga.health coordinators"

netstat -ano | findstr ":8080" >nul 2>&1
if %ERRORLEVEL% EQU 0 (
    echo Server is already running on port 8080.
    start "" "http://localhost:8080/"
    exit /b 0
)

echo Starting suga.health Care Coordinator Hub on port 8080...
start "" "http://localhost:8080/"
"C:\Users\t1909\AppData\Local\Programs\Python\Python312\python.exe" serve.py
pause
