@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ================================================
echo  Inventario da Cruz Vermelha
echo ================================================
if not exist node_modules (
  echo A instalar dependencias. Aguarde...
  call npm install
  if errorlevel 1 (
    echo.
    echo Ocorreu um erro durante a instalacao.
    pause
    exit /b 1
  )
)
echo.
echo A iniciar o sistema...
echo Aplicacao: http://localhost:1337/index.html
echo Gestor: gestor@cruzvermelha.local
echo Palavra-passe: CruzVermelha2026!
echo.
call npm run develop
pause
