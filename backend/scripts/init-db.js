/**
 * 数据库初始化脚本
 * 运行: node scripts/init-db.js
 */

require('dotenv').config({ path: __dirname + '/../.env' });
const { db } = require('../database/db');

async function init() {
    console.log('正在初始化数据库...');
    
    try {
        await db.initTables();
        console.log('✅ 数据库初始化完成');
        process.exit(0);
    } catch (err) {
        console.error('❌ 数据库初始化失败:', err);
        process.exit(1);
    }
}

init();
