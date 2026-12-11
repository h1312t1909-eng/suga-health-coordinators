@echo off
title Deploy suga.health to Vercel
cd /d C:\PROJECTS\suga.health coordinators
cls
echo ============================================================
echo      suga.health Care Coordinator Hub - Vercel Deploy
echo ============================================================
echo.
echo Deploying updates to production...
vercel --prod --yes
echo.
echo ============================================================
echo   Deployed to https://suga-health-coordinators.vercel.app
echo ============================================================
echo.
pause
