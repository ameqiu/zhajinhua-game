const mysql = require('mysql2/promise');
require('dotenv').config();

async function checkTable() {
    const conn = await mysql.createConnection({
        host: process.env.DB_HOST || 'localhost',
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD || '',
        database: process.env.DB_NAME || 'zhajinhua'
    });
    
    const [rows] = await conn.execute('DESCRIBE system_config');
    console.log('system_config 表结构:');
    rows.forEach(row => {
        console.log('  ' + row.Field + ': ' + row.Type);
    });
    
    const [configs] = await conn.execute('SELECT * FROM system_config');
    console.log('\n当前配置:');
    configs.forEach(c => {
        console.log('  ' + c.config_key + ': ' + c.config_value);
    });
    
    await conn.end();
}

checkTable().catch(console.error);
