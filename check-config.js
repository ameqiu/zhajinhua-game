const { db } = require('./backend/database/db');

async function checkConfig() {
    try {
        const configs = await db.query('SELECT config_key, config_value FROM system_config WHERE config_key = ?', ['usdt_trc20_address']);
        console.log('配置:', configs);
    } catch (err) {
        console.error('查询失败:', err.message);
    }
    process.exit(0);
}

checkConfig();
