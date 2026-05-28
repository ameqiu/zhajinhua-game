@echo off
chcp 65001 >nul
echo ================================================
echo   炸金花 Pro 2.0 数据库初始化脚本
echo ================================================
echo.

set /p DB_HOST=请输入数据库主机地址 (默认: localhost): 
if "%DB_HOST%"=="" set DB_HOST=localhost

set /p DB_USER=请输入数据库用户名 (默认: root): 
if "%DB_USER%"=="" set DB_USER=root

set /p DB_PASSWORD=请输入数据库密码: 
set /p DB_NAME=请输入数据库名 (默认: zhajinhua): 
if "%DB_NAME%"=="" set DB_NAME=zhajinhua

echo.
echo 数据库配置:
echo   主机: %DB_HOST%
echo   用户: %DB_USER%
echo   数据库: %DB_NAME%
echo.

set /p CONFIRM=确认初始化数据库? (y/n): 
if /i not "%CONFIRM%"=="y" (
    echo 已取消
    pause
    exit /b
)

echo.
echo 正在初始化数据库...

mysql -h%DB_HOST% -u%DB_USER% -p%DB_PASSWORD% < database\schema.sql

if %errorlevel% equ 0 (
    echo.
    echo ================================================
    echo   数据库初始化成功!
    echo ================================================
    echo.
    
    rem 更新 .env 文件
    echo 正在更新配置文件...
    (
        echo # 数据库配置
        echo DB_HOST=%DB_HOST%
        echo DB_USER=%DB_USER%
        echo DB_PASSWORD=%DB_PASSWORD%
        echo DB_NAME=%DB_NAME%
        echo.
        echo # 服务器端口
        echo PORT=3001
        echo.
        echo # TronGrid API Key
        echo TRONGRID_API_KEY=
        echo.
        echo # USDT TRC20 收款地址
        echo USDT_TRC20_ADDRESS=TN7z8YqKkYNXVQdVCHMjEiZFnBp2M0
        echo.
        echo # 筹码兑换比例
        echo CHIP_RATE=1000
        echo.
        echo # 最小/最大充值金额
        echo MIN_RECHARGE=10
        echo MAX_RECHARGE=10000
    ) > backend\.env
    
    echo 配置文件已更新: backend\.env
    echo.
    echo 下一步:
    echo   1. cd backend
    echo   2. npm install
    echo   3. npm start
    echo.
) else (
    echo.
    echo ================================================
    echo   数据库初始化失败!
    echo ================================================
    echo.
    echo 请检查:
    echo   1. MySQL服务是否启动
    echo   2. 用户名密码是否正确
    echo   3. 是否有创建数据库权限
    echo.
)

pause
