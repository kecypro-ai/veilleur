@echo off
rem Un double-clic ouvre Veilleur dans le navigateur. Pour l arreter : fermer la fenetre "Veilleur" de la barre des taches.
title Veilleur
cd /d "%~dp0"
chcp 65001 >nul
where node >nul 2>nul
if errorlevel 1 (
  echo Veilleur a besoin de Node.js, version 24 ou plus : https://nodejs.org
  pause
  exit /b 1
)
node veilleur.mjs ouvrir %*
if errorlevel 1 pause
