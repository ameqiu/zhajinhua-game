/**
 * 用户服务模块
 * 处理用户注册、登录、信息管理等
 */

const { db } = require('../database/db');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const SALT_ROUNDS = 12;

async function hashPassword(password) {
    return await bcrypt.hash(password, SALT_ROUNDS);
}

async function verifyPassword(password, hashedPassword) {
    return await bcrypt.compare(password, hashedPassword);
}

function generateToken(userId) {
    const timestamp = Date.now();
    const random = Math.random().toString(36).substring(2);
    return crypto.createHash('sha256').update(`${userId}_${timestamp}_${random}`).digest('hex');
}

class UserService {
    async register(username, password, email = null, phone = null) {
        const existingUser = await db.query(
            'SELECT id FROM users WHERE username = $1',
            [username]
        );

        if (existingUser.length > 0) {
            return { success: false, message: '用户名已存在' };
        }

        if (email) {
            const existingEmail = await db.query(
                'SELECT id FROM users WHERE email = $1',
                [email]
            );
            if (existingEmail.length > 0) {
                return { success: false, message: '邮箱已被注册' };
            }
        }

        if (phone) {
            const existingPhone = await db.query(
                'SELECT id FROM users WHERE phone = $1',
                [phone]
            );
            if (existingPhone.length > 0) {
                return { success: false, message: '手机号已被注册' };
            }
        }

        const hashedPassword = await hashPassword(password);
        const result = await db.query(
            'INSERT INTO users (username, password, email, phone, chips) VALUES ($1, $2, $3, $4, $5) RETURNING id',
            [username, hashedPassword, email, phone, 0]
        );

        const userId = result[0].id;
        const token = generateToken(userId);

        return {
            success: true,
            message: '注册成功',
            userId: userId,
            username: username,
            token: token,
            chips: 0
        };
    }

    async login(username, password) {
        const users = await db.query(
            'SELECT id, username, password, nickname, avatar, chips, status FROM users WHERE username = $1',
            [username]
        );

        if (users.length === 0) {
            return { success: false, message: '用户名或密码错误' };
        }

        const user = users[0];

        const isPasswordValid = await verifyPassword(password, user.password);
        if (!isPasswordValid) {
            return { success: false, message: '用户名或密码错误' };
        }

        if (user.status === 0) {
            return { success: false, message: '账号已被禁用' };
        }

        await db.query(
            'UPDATE users SET last_login_at = NOW() WHERE id = $1',
            [user.id]
        );

        const token = generateToken(user.id);

        return {
            success: true,
            message: '登录成功',
            userId: user.id,
            username: user.username,
            nickname: user.nickname,
            avatar: user.avatar,
            token: token,
            chips: user.chips
        };
    }

    async getUserById(userId) {
        const users = await db.query(
            'SELECT id, username, nickname, avatar, email, phone, chips, total_recharge, total_withdraw, created_at, last_login_at FROM users WHERE id = $1',
            [userId]
        );

        if (users.length === 0) {
            return null;
        }

        return users[0];
    }

    async updateChips(userId, amount, type = 'game') {
        return await db.transaction(async (conn) => {
            const userResult = await conn.query(
                'SELECT chips FROM users WHERE id = $1 FOR UPDATE',
                [userId]
            );

            if (!userResult.rows || userResult.rows.length === 0) {
                throw new Error('用户不存在');
            }

            const user = userResult.rows[0];
            const newChips = parseInt(user.chips) + amount;

            if (newChips < 0) {
                throw new Error('筹码不足');
            }

            await conn.query(
                'UPDATE users SET chips = $1 WHERE id = $2',
                [newChips, userId]
            );

            return { success: true, chips: newChips };
        });
    }

    async setChips(userId, chips) {
        const parsed = parseInt(chips);
        const safeChips = (!isNaN(parsed) && isFinite(parsed) && parsed >= 0) ? parsed : 0;
        console.log(`[setChips] userId=${userId}, input_chips=${chips}, safeChips=${safeChips}`);
        await db.query(
            'UPDATE users SET chips = $1 WHERE id = $2',
            [safeChips, userId]
        );
        return { success: true, chips: safeChips };
    }

    async updateProfile(userId, { nickname, email, phone }) {
        const existingUser = await db.query(
            'SELECT id, nickname, nickname_updated_at FROM users WHERE id = $1',
            [userId]
        );
        if (existingUser.length === 0) {
            return { success: false, message: '用户不存在' };
        }

        if (nickname && nickname !== existingUser[0].nickname) {
            const lastUpdated = existingUser[0].nickname_updated_at;
            if (lastUpdated) {
                const oneMonthAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
                if (new Date(lastUpdated) > oneMonthAgo) {
                    const remainingDays = Math.ceil((new Date(lastUpdated).getTime() + 30 * 24 * 60 * 60 * 1000 - Date.now()) / (24 * 60 * 60 * 1000));
                    return { success: false, message: `昵称修改冷却中，还需等待${remainingDays}天` };
                }
            }
        }

        if (email) {
            const existingEmail = await db.query(
                'SELECT id FROM users WHERE email = $1 AND id != $2',
                [email, userId]
            );
            if (existingEmail.length > 0) {
                return { success: false, message: '邮箱已被注册' };
            }
        }

        if (phone) {
            const existingPhone = await db.query(
                'SELECT id FROM users WHERE phone = $1 AND id != $2',
                [phone, userId]
            );
            if (existingPhone.length > 0) {
                return { success: false, message: '手机号已被注册' };
            }
        }

        if (nickname && nickname !== existingUser[0].nickname) {
            await db.query(
                'UPDATE users SET nickname = $1, email = $2, phone = $3, nickname_updated_at = NOW() WHERE id = $4',
                [nickname || null, email || null, phone || null, userId]
            );
        } else {
            await db.query(
                'UPDATE users SET nickname = $1, email = $2, phone = $3 WHERE id = $4',
                [nickname || null, email || null, phone || null, userId]
            );
        }

        return { success: true, message: '个人信息更新成功' };
    }

    async updateAvatar(userId, avatarKey) {
        const VALID_AVATARS = ['default', 'cool', 'cowboy', 'ninja', 'fox', 'cat', 'lion', 'panda'];

        if (!VALID_AVATARS.includes(avatarKey)) {
            return { success: false, message: '无效的头像选择' };
        }

        const existingUser = await db.query(
            'SELECT id FROM users WHERE id = $1',
            [userId]
        );
        if (existingUser.length === 0) {
            return { success: false, message: '用户不存在' };
        }

        await db.query(
            'UPDATE users SET avatar = $1 WHERE id = $2',
            [avatarKey, userId]
        );

        return { success: true, message: '头像更新成功', avatar: avatarKey };
    }

    async changePassword(userId, oldPassword, newPassword) {
        const users = await db.query(
            'SELECT password FROM users WHERE id = $1',
            [userId]
        );

        if (users.length === 0) {
            return { success: false, message: '用户不存在' };
        }

        const isOldPasswordValid = await verifyPassword(oldPassword, users[0].password);
        if (!isOldPasswordValid) {
            return { success: false, message: '原密码错误' };
        }

        const hashedNewPassword = await hashPassword(newPassword);
        await db.query(
            'UPDATE users SET password = $1 WHERE id = $2',
            [hashedNewPassword, userId]
        );

        return { success: true, message: '密码修改成功' };
    }

    async resetPassword(username, email, newPassword) {
        const users = await db.query(
            'SELECT id FROM users WHERE username = $1 AND email = $2',
            [username, email]
        );

        if (users.length === 0) {
            return { success: false, message: '用户名或邮箱不正确' };
        }

        const user = users[0];
        const hashedPassword = await hashPassword(newPassword);

        await db.query(
            'UPDATE users SET password = $1 WHERE id = $2',
            [hashedPassword, user.id]
        );

        return { success: true, message: '密码重置成功，请使用新密码登录' };
    }

    async getUserList(page = 1, pageSize = 20) {
        const offset = (page - 1) * pageSize;

        const users = await db.query(
            'SELECT id, username, email, phone, chips, status, created_at, last_login_at FROM users ORDER BY id DESC LIMIT $1 OFFSET $2',
            [pageSize, offset]
        );

        const countResult = await db.query('SELECT COUNT(*) as total FROM users');

        return {
            users: users,
            total: parseInt(countResult[0].total),
            page: page,
            pageSize: pageSize
        };
    }

    async adminLogin(username, password) {
        const users = await db.query(
            'SELECT id, username, password, status FROM users WHERE username = $1',
            [username]
        );

        if (users.length > 0 && users[0].status === 2) {
            const user = users[0];
            const isPasswordValid = await verifyPassword(password, user.password);
            if (!isPasswordValid) {
                return { success: false, message: '用户名或密码错误' };
            }

            const token = generateToken(user.id);
            return {
                success: true,
                message: '管理员登录成功',
                userId: user.id,
                username: user.username,
                token: token
            };
        }

        const admins = await db.query(
            'SELECT id, username, password, role, status FROM admins WHERE username = $1',
            [username]
        );

        if (admins.length === 0) {
            return { success: false, message: '用户名或密码错误' };
        }

        const admin = admins[0];

        const isPasswordValid = await verifyPassword(password, admin.password);
        if (!isPasswordValid) {
            return { success: false, message: '用户名或密码错误' };
        }

        if (admin.status !== 1) {
            return { success: false, message: '管理员账号已禁用' };
        }

        const token = generateToken(admin.id);

        return {
            success: true,
            message: '管理员登录成功',
            userId: admin.id,
            username: admin.username,
            token: token
        };
    }

    async getUserListForAdmin(page = 1, pageSize = 20, search = '') {
        const offset = parseInt((page - 1) * pageSize) || 0;
        const limit = parseInt(pageSize) || 20;
        const safeOffset = parseInt(offset) || 0;

        let whereClause = '';
        let params = [];
        if (search) {
            whereClause = 'WHERE username LIKE $1 OR nickname LIKE $1 OR CAST(id AS TEXT) LIKE $1';
            const likeQuery = `%${search}%`;
            params = [likeQuery];
        }

        const users = await db.query(
            `SELECT id, username, nickname, chips, status, created_at FROM users ${whereClause} ORDER BY id DESC LIMIT ${limit} OFFSET ${safeOffset}`,
            params
        );

        const countResult = await db.query(`SELECT COUNT(*) as total FROM users ${whereClause}`, params);

        return {
            users: users,
            total: parseInt(countResult[0].total),
            page: page,
            pageSize: pageSize
        };
    }

    async addFriend(userId, friendUserId) {
        if (userId === friendUserId) return { success: false, message: '不能添加自己' };
        const existing = await db.query(
            'SELECT id FROM friends WHERE user_id = $1 AND friend_id = $2',
            [userId, friendUserId]
        );
        if (existing.length > 0) return { success: false, message: '已经是好友' };
        await db.query('INSERT INTO friends (user_id, friend_id) VALUES ($1, $2) ON CONFLICT (user_id, friend_id) DO NOTHING',
            [userId, friendUserId]);
        await db.query('INSERT INTO friends (user_id, friend_id) VALUES ($1, $2) ON CONFLICT (user_id, friend_id) DO NOTHING',
            [friendUserId, userId]);
        return { success: true };
    }

    async removeFriend(userId, friendUserId) {
        await db.query('DELETE FROM friends WHERE (user_id = $1 AND friend_id = $2) OR (user_id = $2 AND friend_id = $1)',
            [userId, friendUserId]);
        return { success: true };
    }

    async getFriendList(userId) {
        const rows = await db.query(
            `SELECT u.id, u.username, u.nickname, u.avatar,
                    EXISTS(SELECT 1 FROM friends f2 WHERE f2.user_id = $1 AND f2.friend_id = u.id) as is_mutual
             FROM friends f
             JOIN users u ON f.friend_id = u.id
             WHERE f.user_id = $1
             ORDER BY f.created_at DESC`,
            [userId]
        );
        return rows.map(r => ({
            userId: r.id,
            username: r.username,
            nickname: r.nickname,
            avatar: r.avatar || 'default'
        }));
    }

    async isFriend(userId, friendUserId) {
        const rows = await db.query(
            'SELECT id FROM friends WHERE user_id = $1 AND friend_id = $2',
            [userId, friendUserId]
        );
        return rows.length > 0;
    }

    async savePrivateMessage(fromUserId, toUserId, message) {
        await db.query(
            'INSERT INTO private_messages (from_user_id, to_user_id, message) VALUES ($1, $2, $3)',
            [fromUserId, toUserId, message]
        );
    }

    async getPrivateMessages(userId, friendUserId, limit = 50) {
        const rows = await db.query(
            `SELECT pm.*, u1.nickname as from_nickname, u2.nickname as to_nickname
             FROM private_messages pm
             JOIN users u1 ON pm.from_user_id = u1.id
             JOIN users u2 ON pm.to_user_id = u2.id
             WHERE (pm.from_user_id = $1 AND pm.to_user_id = $2)
                OR (pm.from_user_id = $2 AND pm.to_user_id = $1)
             ORDER BY pm.created_at DESC
             LIMIT $3`,
            [userId, friendUserId, limit]
        );
        return rows.reverse();
    }

    async getUserIdByUsername(username) {
        const rows = await db.query('SELECT id FROM users WHERE username = $1', [username]);
        return rows.length > 0 ? rows[0].id : null;
    }

    async getUserIdByNameOrNickname(name) {
        const rows = await db.query('SELECT id FROM users WHERE username = $1 OR nickname = $1', [name]);
        return rows.length > 0 ? rows[0].id : null;
    }

    async getUserStats(userId) {
        const rows = await db.query(
            'SELECT total_games, win_games, win_rate FROM battle_stats WHERE user_id = $1',
            [userId]
        );
        if (rows.length === 0) return { totalGames: 0, winGames: 0, winRate: 0 };
        return {
            totalGames: rows[0].total_games || 0,
            winGames: rows[0].win_games || 0,
            winRate: rows[0].win_rate || 0
        };
    }
}

module.exports = { UserService, hashPassword, verifyPassword, generateToken };
