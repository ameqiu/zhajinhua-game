const mysql = require('mysql2/promise');

async function test() {
    try {
        const conn = await mysql.createConnection({
            host: 'localhost',
            user: 'root',
            password: 'liming708428',
            database: 'zhajinhua'
        });
        
        console.log('✅ 数据库连接成功');
        
        // 检查所有表
        const [tables] = await conn.query('SHOW TABLES');
        console.log('📋 数据库表:', tables.map(t => Object.values(t)[0]).join(', '));
        
        // 检查管理员账户
        const [admins] = await conn.query('SELECT * FROM admins LIMIT 1');
        console.log('👤 管理员:', admins.length > 0 ? admins[0].username : '无');
        
        // 检查用户
        const [users] = await conn.query('SELECT COUNT(*) as c FROM users');
        console.log('👥 用户数量:', users[0].c);
        
        // 检查充值记录
        const [recharge] = await conn.query('SELECT COUNT(*) as c FROM recharge_records');
        console.log('💰 充值记录:', recharge[0].c);
        
        // 检查提现记录
        const [withdraw] = await conn.query('SELECT COUNT(*) as c FROM withdraw_records');
        console.log('💸 提现记录:', withdraw[0].c);
        
        // 检查配置
        const [config] = await conn.query('SELECT config_value FROM system_config WHERE config_key = "usdt_address"');
        console.log('⚙️ 收款地址:', config.length > 0 ? config[0].config_value.substring(0,20)+'...' : '未设置');
        
        await conn.end();
    } catch (e) {
        console.error('❌ 错误:', e.message);
    }
}

test();
