/**
 * 内存模式文件持久化存储
 * 当数据库不可用时，将用户数据保存到JSON文件
 */

const fs = require('fs');
const path = require('path');

const STORAGE_FILE = path.join(__dirname, '../../data/memory_users.json');
const STORAGE_DIR = path.dirname(STORAGE_FILE);

let users = new Map();
let saveTimeout = null;

// 确保目录存在
function ensureDir() {
    if (!fs.existsSync(STORAGE_DIR)) {
        fs.mkdirSync(STORAGE_DIR, { recursive: true });
    }
}

// 加载用户数据
function load() {
    try {
        ensureDir();
        if (fs.existsSync(STORAGE_FILE)) {
            const data = JSON.parse(fs.readFileSync(STORAGE_FILE, 'utf8'));
            users = new Map(Object.entries(data));
            console.log(`[MemoryStorage] 已加载 ${users.size} 个用户数据`);
        }
    } catch (err) {
        console.error('[MemoryStorage] 加载失败:', err.message);
        users = new Map();
    }
}

// 保存用户数据（延迟保存，避免频繁IO）
function save() {
    if (saveTimeout) {
        clearTimeout(saveTimeout);
    }
    saveTimeout = setTimeout(() => {
        try {
            ensureDir();
            const data = Object.fromEntries(users);
            fs.writeFileSync(STORAGE_FILE, JSON.stringify(data, null, 2), 'utf8');
            console.log(`[MemoryStorage] 已保存 ${users.size} 个用户数据`);
        } catch (err) {
            console.error('[MemoryStorage] 保存失败:', err.message);
        }
        saveTimeout = null;
    }, 1000);
}

// 获取用户
function get(username) {
    return users.get(username);
}

// 设置用户
function set(username, userData) {
    users.set(username, userData);
    save();
}

// 检查用户是否存在
function has(username) {
    return users.has(username);
}

// 删除用户
function delete_(username) {
    users.delete(username);
    save();
}

// 获取所有用户
function getAll() {
    return users;
}

// 初始化
load();

module.exports = {
    get,
    set,
    has,
    delete: delete_,
    getAll,
    load,
    save
};
