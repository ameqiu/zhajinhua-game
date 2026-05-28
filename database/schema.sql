-- ================================================
-- 炸金花 Pro 2.0 数据库模式
-- 数据库: zhajinhua
-- 字符集: utf8mb4
-- 引擎: InnoDB
-- ================================================

-- 创建数据库
CREATE DATABASE IF NOT EXISTS zhajinhua 
DEFAULT CHARACTER SET utf8mb4 
DEFAULT COLLATE utf8mb4_unicode_ci;

USE zhajinhua;

-- ================================================
-- 1. 用户表 (users)
-- ================================================
CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY COMMENT '用户ID',
    username VARCHAR(32) UNIQUE NOT NULL COMMENT '用户名',
    password VARCHAR(255) NOT NULL COMMENT '密码哈希(bcrypt)',
    email VARCHAR(100) UNIQUE COMMENT '邮箱(用于找回密码)',
    phone VARCHAR(20) UNIQUE COMMENT '手机号',
    nickname VARCHAR(32) DEFAULT NULL COMMENT '昵称',
    avatar VARCHAR(50) DEFAULT 'default' COMMENT '头像标识',
    chips BIGINT DEFAULT 10000 COMMENT '游戏筹码',
    total_recharge DECIMAL(18, 6) DEFAULT 0 COMMENT '累计充值USDT',
    total_withdraw DECIMAL(18, 6) DEFAULT 0 COMMENT '累计提现USDT',
    status TINYINT DEFAULT 1 COMMENT '状态: 0-禁用 1-正常',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP COMMENT '注册时间',
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    last_login_at TIMESTAMP NULL COMMENT '最后登录时间',
    
    INDEX idx_username (username),
    INDEX idx_status (status),
    INDEX idx_created_at (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='用户表';

-- ================================================
-- 2. USDT充值记录表 (recharge_records)
-- ================================================
CREATE TABLE IF NOT EXISTS recharge_records (
    id INT AUTO_INCREMENT PRIMARY KEY COMMENT '记录ID',
    user_id INT NOT NULL COMMENT '用户ID',
    order_no VARCHAR(64) UNIQUE NOT NULL COMMENT '订单号',
    amount DECIMAL(18, 6) NOT NULL COMMENT '充值金额USDT',
    tx_hash VARCHAR(100) COMMENT '区块链交易哈希',
    from_address VARCHAR(50) COMMENT '付款TRC20地址',
    to_address VARCHAR(50) NOT NULL COMMENT '收款TRC20地址',
    status TINYINT DEFAULT 0 COMMENT '状态: 0-待支付 1-已支付 2-已完成 3-已取消',
    confirm_count INT DEFAULT 0 COMMENT '区块链确认数',
    chips_amount BIGINT DEFAULT 0 COMMENT '兑换筹码数量',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    paid_at TIMESTAMP NULL COMMENT '支付时间',
    completed_at TIMESTAMP NULL COMMENT '完成时间',
    expired_at TIMESTAMP NOT NULL COMMENT '过期时间',
    remark VARCHAR(255) COMMENT '备注',
    
    INDEX idx_user_id (user_id),
    INDEX idx_order_no (order_no),
    INDEX idx_tx_hash (tx_hash),
    INDEX idx_status (status),
    INDEX idx_created_at (created_at),
    
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='USDT TRC20充值记录表';

-- ================================================
-- 3. 提现记录表 (withdraw_records)
-- ================================================
CREATE TABLE IF NOT EXISTS withdraw_records (
    id INT AUTO_INCREMENT PRIMARY KEY COMMENT '记录ID',
    user_id INT NOT NULL COMMENT '用户ID',
    order_no VARCHAR(64) UNIQUE NOT NULL COMMENT '订单号',
    amount DECIMAL(18, 6) NOT NULL COMMENT '提现金额USDT',
    fee DECIMAL(18, 6) DEFAULT 0 COMMENT '手续费USDT(5%)',
    actual_amount DECIMAL(18, 6) DEFAULT 0 COMMENT '实际到账USDT(扣除手续费后)',
    chips_amount BIGINT NOT NULL COMMENT '扣除筹码数量',
    to_address VARCHAR(50) NOT NULL COMMENT 'TRC20收款地址',
    status TINYINT DEFAULT 0 COMMENT '状态: 0-待审核 1-已通过 2-已拒绝 3-已取消',
    admin_remark VARCHAR(255) COMMENT '管理员备注',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP COMMENT '申请时间',
    processed_at TIMESTAMP NULL COMMENT '处理时间',
    
    INDEX idx_user_id (user_id),
    INDEX idx_order_no (order_no),
    INDEX idx_status (status),
    INDEX idx_created_at (created_at),
    
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='提现记录表';

-- ================================================
-- 4. 游戏记录表 (game_records)
-- ================================================
CREATE TABLE IF NOT EXISTS game_records (
    id INT AUTO_INCREMENT PRIMARY KEY COMMENT '记录ID',
    room_id VARCHAR(50) NOT NULL COMMENT '房间ID',
    room_name VARCHAR(100) COMMENT '房间名称',
    room_type VARCHAR(20) COMMENT '场次类型',
    user_id INT NOT NULL COMMENT '用户ID',
    username VARCHAR(32) COMMENT '用户名',
    action VARCHAR(20) NOT NULL COMMENT '操作: look/fold/call/raise/allin/compare',
    amount BIGINT DEFAULT 0 COMMENT '操作金额',
    pot BIGINT DEFAULT 0 COMMENT '当前底池',
    cards JSON COMMENT '手牌(JSON格式)',
    hand_type VARCHAR(50) COMMENT '牌型',
    is_winner TINYINT DEFAULT 0 COMMENT '是否获胜',
    win_amount BIGINT DEFAULT 0 COMMENT '赢得金额',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP COMMENT '操作时间',
    
    INDEX idx_room_id (room_id),
    INDEX idx_user_id (user_id),
    INDEX idx_action (action),
    INDEX idx_created_at (created_at),
    
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='游戏操作记录表';

-- ================================================
-- 5. 游戏结算记录表 (game_settlements)
-- ================================================
CREATE TABLE IF NOT EXISTS game_settlements (
    id INT AUTO_INCREMENT PRIMARY KEY COMMENT '记录ID',
    room_id VARCHAR(50) NOT NULL COMMENT '房间ID',
    room_name VARCHAR(100) COMMENT '房间名称',
    room_type VARCHAR(20) COMMENT '场次类型',
    winner_id INT NOT NULL COMMENT '赢家用户ID',
    winner_name VARCHAR(32) COMMENT '赢家用户名',
    total_pot BIGINT NOT NULL COMMENT '总底池',
    player_count INT DEFAULT 0 COMMENT '参与人数',
    round_count INT DEFAULT 0 COMMENT '回合数',
    duration_seconds INT DEFAULT 0 COMMENT '游戏时长(秒)',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP COMMENT '结算时间',
    
    INDEX idx_room_id (room_id),
    INDEX idx_winner_id (winner_id),
    INDEX idx_created_at (created_at),
    
    FOREIGN KEY (winner_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='游戏结算记录表';

-- ================================================
-- 6. 系统配置表 (system_config)
-- ================================================
CREATE TABLE IF NOT EXISTS system_config (
    id INT AUTO_INCREMENT PRIMARY KEY COMMENT '配置ID',
    config_key VARCHAR(50) UNIQUE NOT NULL COMMENT '配置键',
    config_value TEXT COMMENT '配置值',
    description VARCHAR(255) COMMENT '配置描述',
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    
    INDEX idx_config_key (config_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='系统配置表';

-- ================================================
-- 7. 管理员表 (admins)
-- ================================================
CREATE TABLE IF NOT EXISTS admins (
    id INT AUTO_INCREMENT PRIMARY KEY COMMENT '管理员ID',
    username VARCHAR(32) UNIQUE NOT NULL COMMENT '用户名',
    password VARCHAR(255) NOT NULL COMMENT '密码哈希',
    nickname VARCHAR(32) COMMENT '昵称',
    role VARCHAR(20) DEFAULT 'admin' COMMENT '角色: super_admin/admin/operator',
    permissions JSON COMMENT '权限列表',
    status TINYINT DEFAULT 1 COMMENT '状态: 0-禁用 1-正常',
    last_login_at TIMESTAMP NULL COMMENT '最后登录时间',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    
    INDEX idx_username (username),
    INDEX idx_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='管理员表';

-- ================================================
-- 8. 用户登录日志表 (login_logs)
-- ================================================
CREATE TABLE IF NOT EXISTS login_logs (
    id INT AUTO_INCREMENT PRIMARY KEY COMMENT '日志ID',
    user_id INT COMMENT '用户ID(管理员登录为NULL)',
    admin_id INT COMMENT '管理员ID(用户登录为NULL)',
    username VARCHAR(32) NOT NULL COMMENT '用户名',
    login_type VARCHAR(20) NOT NULL COMMENT '登录类型: user/admin',
    ip_address VARCHAR(50) COMMENT 'IP地址',
    user_agent VARCHAR(255) COMMENT '浏览器标识',
    login_status TINYINT NOT NULL COMMENT '登录状态: 0-失败 1-成功',
    fail_reason VARCHAR(100) COMMENT '失败原因',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP COMMENT '登录时间',
    
    INDEX idx_user_id (user_id),
    INDEX idx_admin_id (admin_id),
    INDEX idx_login_type (login_type),
    INDEX idx_created_at (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='登录日志表';

-- ================================================
-- 初始化系统配置数据
-- ================================================
INSERT IGNORE INTO system_config (config_key, config_value, description) VALUES
('usdt_trc20_address', 'TN7z8YqKkYNXVQdVCHMjEiZFnBp2M0', 'USDT TRC20收款地址'),
('min_recharge', '10', '最小充值金额(USDT)'),
('max_recharge', '10000', '最大充值金额(USDT)'),
('recharge_expire_minutes', '30', '充值订单过期时间(分钟)'),
('required_confirmations', '15', 'TRC20所需确认数'),
('chip_to_usdt_rate', '1000', '筹码兑换USDT比例(1 USDT = ? 筹码)'),
('min_withdraw', '10', '最小提现金额(USDT)'),
('max_withdraw', '50000', '最大提现金额(USDT)'),
('auto_approve_threshold', '100', '充值自动审核阈值(USDT)'),
('game_timeout_seconds', '30', '游戏操作超时时间(秒)'),
('max_reconnect_attempts', '5', '最大重连次数');

-- ================================================
-- 初始化默认管理员 (密码: admin123)
-- ================================================
INSERT IGNORE INTO admins (username, password, nickname, role, permissions) VALUES
('admin', '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZRGdjGm/n3vX/qJ3KNXqQZQZQZQZ', '超级管理员', 'super_admin', '["all"]');

-- ================================================
-- 数据库视图
-- ================================================

-- 用户统计视图
CREATE OR REPLACE VIEW v_user_stats AS
SELECT 
    u.id,
    u.username,
    u.nickname,
    u.chips,
    u.total_recharge,
    u.total_withdraw,
    u.created_at,
    u.last_login_at,
    COUNT(DISTINCT gr.id) as game_count,
    SUM(CASE WHEN gr.is_winner = 1 THEN 1 ELSE 0 END) as win_count,
    SUM(gr.win_amount) as total_win
FROM users u
LEFT JOIN game_records gr ON u.id = gr.user_id
WHERE u.status = 1
GROUP BY u.id;

-- 充值统计视图
CREATE OR REPLACE VIEW v_recharge_stats AS
SELECT 
    DATE(created_at) as date,
    COUNT(*) as order_count,
    SUM(CASE WHEN status = 2 THEN 1 ELSE 0 END) as completed_count,
    SUM(CASE WHEN status = 2 THEN amount ELSE 0 END) as completed_amount,
    SUM(CASE WHEN status = 0 THEN 1 ELSE 0 END) as pending_count,
    SUM(CASE WHEN status = 0 THEN amount ELSE 0 END) as pending_amount
FROM recharge_records
GROUP BY DATE(created_at);

-- ================================================
-- 存储过程
-- ================================================

-- 用户筹码变动存储过程
DELIMITER //
CREATE PROCEDURE sp_update_chips(
    IN p_user_id INT,
    IN p_amount BIGINT,
    IN p_type VARCHAR(20)
)
BEGIN
    DECLARE v_new_chips BIGINT;
    
    START TRANSACTION;
    
    IF p_type = 'add' THEN
        UPDATE users SET chips = chips + p_amount WHERE id = p_user_id;
    ELSEIF p_type = 'subtract' THEN
        UPDATE users SET chips = chips - p_amount WHERE id = p_user_id;
    END IF;
    
    SELECT chips INTO v_new_chips FROM users WHERE id = p_user_id;
    
    COMMIT;
    
    SELECT v_new_chips as new_chips;
END //
DELIMITER ;

-- ================================================
-- 触发器
-- ================================================

-- 用户注册后自动记录
DELIMITER //
CREATE TRIGGER tr_user_insert AFTER INSERT ON users
FOR EACH ROW
BEGIN
    INSERT INTO login_logs (user_id, username, login_type, login_status, ip_address)
    VALUES (NEW.id, NEW.username, 'user', 1, 'system');
END //
DELIMITER ;

-- ================================================
-- 完成提示
-- ================================================
SELECT '数据库初始化完成!' as message;
SELECT COUNT(*) as table_count FROM information_schema.tables WHERE table_schema = 'zhajinhua';
