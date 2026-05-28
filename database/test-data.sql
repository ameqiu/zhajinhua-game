-- ================================================
-- 炸金花 Pro 2.0 测试数据
-- ================================================

USE zhajinhua;

-- 插入测试用户 (密码都是: test123456)
INSERT IGNORE INTO users (username, password, email, nickname, chips) VALUES
('测试玩家1', '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZRGdjGm/n3vX/qJ3KNXqQZQZQZQZ', 'player1@test.com', '幸运玩家1', 10000),
('测试玩家2', '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZRGdjGm/n3vX/qJ3KNXqQZQZQZQZ', 'player2@test.com', '幸运玩家2', 10000),
('测试玩家3', '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZRGdjGm/n3vX/qJ3KNXqQZQZQZQZ', 'player3@test.com', '幸运玩家3', 10000),
('测试玩家4', '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZRGdjGm/n3vX/qJ3KNXqQZQZQZQZ', 'player4@test.com', '幸运玩家4', 10000),
('测试玩家5', '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZRGdjGm/n3vX/qJ3KNXqQZQZQZQZ', 'player5@test.com', '幸运玩家5', 10000),
('测试玩家6', '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZRGdjGm/n3vX/qJ3KNXqQZQZQZQZ', 'player6@test.com', '幸运玩家6', 10000);

-- 插入VIP用户
INSERT IGNORE INTO users (username, password, email, nickname, chips, total_recharge) VALUES
('VIP玩家', '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZRGdjGm/n3vX/qJ3KNXqQZQZQZQZ', 'vip@test.com', '尊贵VIP', 100000, 100);

-- 插入测试充值记录
INSERT IGNORE INTO recharge_records (user_id, order_no, amount, to_address, status, chips_amount, expired_at) VALUES
(1, 'TEST_ORDER_001', 10.000000, 'TN7z8YqKkYNXVQdVCHMjEiZFnBp2M0', 0, 0, DATE_ADD(NOW(), INTERVAL 30 MINUTE)),
(2, 'TEST_ORDER_002', 50.000000, 'TN7z8YqKkYNXVQdVCHMjEiZFnBp2M0', 2, 50000, DATE_ADD(NOW(), INTERVAL -30 MINUTE));

-- 插入测试提现记录
INSERT IGNORE INTO withdraw_records (user_id, order_no, amount, chips_amount, to_address, status) VALUES
(1, 'TEST_WITHDRAW_001', 10.000000, 10000, 'TRxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx', 0);

-- 插入测试游戏记录
INSERT IGNORE INTO game_records (room_id, room_name, room_type, user_id, username, action, amount, pot, cards, hand_type) VALUES
('room_test_001', '新手练习场', 'beginner', 1, '测试玩家1', 'look', 0, 60, '[{"suit":"♠","rank":"A"},{"suit":"♠","rank":"K"},{"suit":"♠","rank":"Q"}]', 'jinhu'),
('room_test_001', '新手练习场', 'beginner', 2, '测试玩家2', 'fold', 0, 60, NULL, NULL),
('room_test_001', '新手练习场', 'beginner', 3, '测试玩家3', 'call', 20, 80, '[{"suit":"♦","rank":"10"},{"suit":"♦","rank":"9"},{"suit":"♦","rank":"8"}]', 'jinhu');

-- 插入测试结算记录
INSERT IGNORE INTO game_settlements (room_id, room_name, room_type, winner_id, winner_name, total_pot, player_count, round_count, duration_seconds) VALUES
('room_test_001', '新手练习场', 'beginner', 1, '测试玩家1', 80, 3, 5, 120);

SELECT '测试数据插入完成!' as message;
SELECT COUNT(*) as user_count FROM users WHERE username LIKE '测试玩家%' OR username = 'VIP玩家';
