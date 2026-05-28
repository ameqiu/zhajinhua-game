-- ================================================
-- 炸金花 Pro 2.0 数据库模式 (MySQL 9.7 兼容版)
-- ================================================

USE zhajinhua;

-- 1. 用户表
CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(32) UNIQUE NOT NULL,
    password VARCHAR(255) NOT NULL,
    email VARCHAR(100) UNIQUE,
    phone VARCHAR(20) UNIQUE,
    nickname VARCHAR(32) DEFAULT NULL,
    avatar VARCHAR(50) DEFAULT 'default',
    chips BIGINT DEFAULT 10000,
    total_recharge DECIMAL(18, 6) DEFAULT 0,
    total_withdraw DECIMAL(18, 6) DEFAULT 0,
    status TINYINT DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    last_login_at TIMESTAMP NULL,
    INDEX idx_username (username),
    INDEX idx_status (status),
    INDEX idx_created_at (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 2. USDT充值记录表
CREATE TABLE IF NOT EXISTS recharge_records (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    order_no VARCHAR(64) UNIQUE NOT NULL,
    amount DECIMAL(18, 6) NOT NULL,
    tx_hash VARCHAR(100),
    from_address VARCHAR(50),
    to_address VARCHAR(50) NOT NULL,
    status TINYINT DEFAULT 0,
    confirm_count INT DEFAULT 0,
    chips_amount BIGINT DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    paid_at TIMESTAMP NULL,
    completed_at TIMESTAMP NULL,
    expired_at TIMESTAMP NOT NULL,
    remark VARCHAR(255),
    INDEX idx_user_id (user_id),
    INDEX idx_order_no (order_no),
    INDEX idx_tx_hash (tx_hash),
    INDEX idx_status (status),
    INDEX idx_created_at (created_at),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 3. 提现记录表
CREATE TABLE IF NOT EXISTS withdraw_records (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    order_no VARCHAR(64) UNIQUE NOT NULL,
    amount DECIMAL(18, 6) NOT NULL,
    fee DECIMAL(18, 6) DEFAULT 0,
    actual_amount DECIMAL(18, 6) DEFAULT 0,
    chips_amount BIGINT NOT NULL,
    to_address VARCHAR(50) NOT NULL,
    status TINYINT DEFAULT 0,
    admin_remark VARCHAR(255),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    processed_at TIMESTAMP NULL,
    INDEX idx_user_id (user_id),
    INDEX idx_order_no (order_no),
    INDEX idx_status (status),
    INDEX idx_created_at (created_at),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 4. 游戏记录表
CREATE TABLE IF NOT EXISTS game_records (
    id INT AUTO_INCREMENT PRIMARY KEY,
    room_id VARCHAR(50) NOT NULL,
    room_name VARCHAR(100),
    room_type VARCHAR(20),
    user_id INT NOT NULL,
    username VARCHAR(32),
    action VARCHAR(20) NOT NULL,
    amount BIGINT DEFAULT 0,
    pot BIGINT DEFAULT 0,
    cards JSON,
    hand_type VARCHAR(50),
    is_winner TINYINT DEFAULT 0,
    win_amount BIGINT DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_room_id (room_id),
    INDEX idx_user_id (user_id),
    INDEX idx_action (action),
    INDEX idx_created_at (created_at),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 5. 游戏结算记录表
CREATE TABLE IF NOT EXISTS game_settlements (
    id INT AUTO_INCREMENT PRIMARY KEY,
    room_id VARCHAR(50) NOT NULL,
    room_name VARCHAR(100),
    room_type VARCHAR(20),
    winner_id INT NOT NULL,
    winner_name VARCHAR(32),
    total_pot BIGINT NOT NULL,
    player_count INT DEFAULT 0,
    round_count INT DEFAULT 0,
    duration_seconds INT DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_room_id (room_id),
    INDEX idx_winner_id (winner_id),
    INDEX idx_created_at (created_at),
    FOREIGN KEY (winner_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 6. 系统配置表
CREATE TABLE IF NOT EXISTS system_config (
    id INT AUTO_INCREMENT PRIMARY KEY,
    config_key VARCHAR(50) UNIQUE NOT NULL,
    config_value TEXT,
    description VARCHAR(255),
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_config_key (config_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 7. 管理员表
CREATE TABLE IF NOT EXISTS admins (
    id INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(32) UNIQUE NOT NULL,
    password VARCHAR(255) NOT NULL,
    nickname VARCHAR(32),
    role VARCHAR(20) DEFAULT 'admin',
    permissions JSON,
    status TINYINT DEFAULT 1,
    last_login_at TIMESTAMP NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_username (username),
    INDEX idx_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 8. 用户登录日志表
CREATE TABLE IF NOT EXISTS login_logs (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT,
    admin_id INT,
    username VARCHAR(32) NOT NULL,
    login_type VARCHAR(20) NOT NULL,
    ip_address VARCHAR(50),
    user_agent VARCHAR(255),
    login_status TINYINT NOT NULL,
    fail_reason VARCHAR(100),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_user_id (user_id),
    INDEX idx_admin_id (admin_id),
    INDEX idx_login_type (login_type),
    INDEX idx_created_at (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 初始化系统配置数据
INSERT IGNORE INTO system_config (config_key, config_value, description) VALUES
('usdt_trc20_address', 'TN7z8YqKkYNXVQdVCHMjEiZFnBp2M0', 'USDT TRC20收款地址'),
('min_recharge', '10', '最小充值金额(USDT)'),
('max_recharge', '10000', '最大充值金额(USDT)'),
('recharge_expire_minutes', '30', '充值订单过期时间(分钟)'),
('required_confirmations', '15', 'TRC20所需确认数'),
('chip_to_usdt_rate', '1000', '筹码兑换USDT比例'),
('min_withdraw', '10', '最小提现金额(USDT)'),
('max_withdraw', '50000', '最大提现金额(USDT)'),
('auto_approve_threshold', '100', '充值自动审核阈值(USDT)'),
('game_timeout_seconds', '30', '游戏操作超时时间(秒)'),
('max_reconnect_attempts', '5', '最大重连次数');

-- 初始化默认管理员
INSERT IGNORE INTO admins (username, password, nickname, role, permissions) VALUES
('admin', '0e650eefb4f5a4f6f3c58b176e05c8c5686b61dd9376fadd5b4dc7fa96d74020', '超级管理员', 'super_admin', '["all"]');
