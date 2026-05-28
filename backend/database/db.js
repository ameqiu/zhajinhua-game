/**
 * 数据库连接模块
 * PostgreSQL数据库配置和连接池
 */

const { Pool } = require('pg');

const dbConfig = {
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'zhajinhua',
    port: parseInt(process.env.DB_PORT) || 5432,
    max: parseInt(process.env.DB_CONNECTION_LIMIT) || 50,
    idleTimeoutMillis: 300000,
    connectionTimeoutMillis: parseInt(process.env.DB_CONNECT_TIMEOUT) || 10000,
};

const pool = new Pool(dbConfig);

pool.on('error', (err) => {
    console.error('[DB] 连接池意外错误:', err);
});

class Database {
    constructor() {
        this.pool = pool;
    }

    async query(sql, params) {
        const result = await this.pool.query(sql, params || []);
        return result.rows;
    }

    async transaction(callback) {
        const client = await this.pool.connect();
        try {
            await client.query('BEGIN');
            const result = await callback(client);
            await client.query('COMMIT');
            return result;
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    }

    async initTables() {
        await this.query(`
            CREATE TABLE IF NOT EXISTS users (
                id SERIAL PRIMARY KEY,
                username VARCHAR(32) UNIQUE NOT NULL,
                password VARCHAR(255) NOT NULL,
                email VARCHAR(100) UNIQUE,
                phone VARCHAR(20) UNIQUE,
                nickname VARCHAR(32) DEFAULT NULL,
                avatar VARCHAR(50) DEFAULT 'default',
                nickname_updated_at TIMESTAMP NULL,
                chips BIGINT DEFAULT 0,
                total_recharge NUMERIC(18, 6) DEFAULT 0,
                total_withdraw NUMERIC(18, 6) DEFAULT 0,
                status SMALLINT DEFAULT 1,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                last_login_at TIMESTAMP NULL
            )
        `);

        await this.query(`
            CREATE TABLE IF NOT EXISTS recharge_records (
                id SERIAL PRIMARY KEY,
                user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                order_no VARCHAR(64) UNIQUE NOT NULL,
                amount NUMERIC(18, 6) NOT NULL,
                tx_hash VARCHAR(100),
                from_address VARCHAR(50),
                to_address VARCHAR(50) NOT NULL,
                status SMALLINT DEFAULT 0,
                confirm_count INT DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                paid_at TIMESTAMP NULL,
                completed_at TIMESTAMP NULL,
                expired_at TIMESTAMP NOT NULL,
                remark VARCHAR(255)
            )
        `);

        await this.query(`
            CREATE TABLE IF NOT EXISTS game_records (
                id SERIAL PRIMARY KEY,
                room_id VARCHAR(50) NOT NULL,
                user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                action VARCHAR(20) NOT NULL,
                amount BIGINT DEFAULT 0,
                pot BIGINT DEFAULT 0,
                cards JSONB,
                hand_type VARCHAR(50),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await this.query(`
            CREATE TABLE IF NOT EXISTS battle_stats (
                id SERIAL PRIMARY KEY,
                user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                total_games INT DEFAULT 0,
                win_games INT DEFAULT 0,
                lose_games INT DEFAULT 0,
                total_profit BIGINT DEFAULT 0,
                max_win BIGINT DEFAULT 0,
                max_lose BIGINT DEFAULT 0,
                win_rate NUMERIC(5, 2) DEFAULT 0,
                avg_profit NUMERIC(10, 2) DEFAULT 0,
                current_streak INT DEFAULT 0,
                max_win_streak INT DEFAULT 0,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await this.query(`
            CREATE TABLE IF NOT EXISTS withdraw_records (
                id SERIAL PRIMARY KEY,
                user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                order_no VARCHAR(64) UNIQUE NOT NULL,
                amount NUMERIC(18, 6) NOT NULL,
                fee NUMERIC(18, 6) DEFAULT 0,
                actual_amount NUMERIC(18, 6) DEFAULT 0,
                chips_amount BIGINT NOT NULL,
                to_address VARCHAR(50) NOT NULL,
                status SMALLINT DEFAULT 0,
                admin_remark VARCHAR(255),
                tx_hash VARCHAR(100),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                processed_at TIMESTAMP NULL
            )
        `);

        await this.query(`
            CREATE TABLE IF NOT EXISTS system_config (
                id SERIAL PRIMARY KEY,
                config_key VARCHAR(50) UNIQUE NOT NULL,
                config_value TEXT,
                description VARCHAR(255),
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await this.query(`
            CREATE TABLE IF NOT EXISTS friends (
                id SERIAL PRIMARY KEY,
                user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                friend_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                CONSTRAINT uk_friend UNIQUE (user_id, friend_id)
            )
        `);

        await this.query(`
            CREATE TABLE IF NOT EXISTS private_messages (
                id SERIAL PRIMARY KEY,
                from_user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                to_user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                message VARCHAR(500) NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await this.query(`
            INSERT INTO system_config (config_key, config_value, description)
            VALUES
            ('usdt_trc20_address', 'XKO63d755bc47b516de2d5a758B06a3EDD9233D6fd7', 'USDT TRC20收款地址'),
            ('min_recharge', '10', '最小充值金额'),
            ('max_recharge', '10000', '最大充值金额'),
            ('recharge_expire_minutes', '30', '充值订单过期时间(分钟)'),
            ('required_confirmations', '15', 'TRC20所需确认数'),
            ('chip_to_usdt_rate', '1000', '筹码兑换USDT比例(1 USDT = ? 筹码)'),
            ('min_withdraw', '10', '最小提现金额USDT'),
            ('max_withdraw', '50000', '最大提现金额USDT'),
            ('auto_approve_threshold', '100', '充值自动审核阈值USDT')
            ON CONFLICT (config_key) DO NOTHING
        `);

        try {
            const addrRow = await this.query("SELECT config_value FROM system_config WHERE config_key = 'usdt_trc20_address'");
            if (addrRow && addrRow.length > 0 && (!addrRow[0].config_value || addrRow[0].config_value.length < 20)) {
                await this.query("UPDATE system_config SET config_value = 'XKO63d755bc47b516de2d5a758B06a3EDD9233D6fd7' WHERE config_key = 'usdt_trc20_address'");
                console.log('[DB] 修复空的TRC20收款地址');
            }
        } catch (err) {
            console.error('[DB] 修复TRC20地址失败:', err);
        }

        try {
            const nickCol = await this.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'nickname'");
            if (!nickCol || nickCol.length === 0) {
                await this.query("ALTER TABLE users ADD COLUMN nickname VARCHAR(32) DEFAULT NULL");
                console.log('[DB] users 表新增 nickname 字段');
            }
            const avatarCol = await this.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'avatar'");
            if (!avatarCol || avatarCol.length === 0) {
                await this.query("ALTER TABLE users ADD COLUMN avatar VARCHAR(50) DEFAULT 'default'");
                console.log('[DB] users 表新增 avatar 字段');
            }
            const nickUpdatedAtCol = await this.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'nickname_updated_at'");
            if (!nickUpdatedAtCol || nickUpdatedAtCol.length === 0) {
                await this.query("ALTER TABLE users ADD COLUMN nickname_updated_at TIMESTAMP NULL");
                console.log('[DB] users 表新增 nickname_updated_at 字段');
            }
        } catch (err) {
            console.error('[DB] 数据库升级失败:', err);
        }

        try {
            const streakCol = await this.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'battle_stats' AND column_name = 'current_streak'");
            if (!streakCol || streakCol.length === 0) {
                await this.query("ALTER TABLE battle_stats ADD COLUMN current_streak INT DEFAULT 0");
                console.log('[DB] battle_stats 表新增 current_streak 字段');
            }
            const maxStreakCol = await this.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'battle_stats' AND column_name = 'max_win_streak'");
            if (!maxStreakCol || maxStreakCol.length === 0) {
                await this.query("ALTER TABLE battle_stats ADD COLUMN max_win_streak INT DEFAULT 0");
                console.log('[DB] battle_stats 表新增 max_win_streak 字段');
            }
        } catch (err) {
            console.error('[DB] battle_stats 表升级失败:', err);
        }

        try {
            const feeCol = await this.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'withdraw_records' AND column_name = 'fee'");
            if (!feeCol || feeCol.length === 0) {
                await this.query("ALTER TABLE withdraw_records ADD COLUMN fee NUMERIC(18, 6) DEFAULT 0");
                console.log('[DB] withdraw_records 表新增 fee 字段');
            }
            const actualCol = await this.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'withdraw_records' AND column_name = 'actual_amount'");
            if (!actualCol || actualCol.length === 0) {
                await this.query("ALTER TABLE withdraw_records ADD COLUMN actual_amount NUMERIC(18, 6) DEFAULT 0");
                console.log('[DB] withdraw_records 表新增 actual_amount 字段');
            }
        } catch (err) {
            console.error('[DB] withdraw_records 表升级失败:', err);
        }

        try {
            const txHashCol = await this.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'withdraw_records' AND column_name = 'tx_hash'");
            if (!txHashCol || txHashCol.length === 0) {
                await this.query("ALTER TABLE withdraw_records ADD COLUMN tx_hash VARCHAR(100)");
                console.log('[DB] withdraw_records 表新增 tx_hash 字段');
            }
        } catch (err) {
            console.error('[DB] withdraw_records tx_hash升级失败:', err);
        }

        console.log('[DB] 数据库表初始化完成');
    }
}

const db = new Database();
module.exports = { db, Database };
