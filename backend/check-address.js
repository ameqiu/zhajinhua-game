require('dotenv').config({ path: __dirname + '/.env' });
const { db } = require('./database/db');

async function check() {
  try {
    const result = await db.query('SELECT config_key, config_value FROM system_config WHERE config_key = ?', ['usdt_trc20_address']);
    console.log('查询结果:', result);
  } catch (e) {
    console.error('错误:', e);
  }
  process.exit(0);
}

check();
