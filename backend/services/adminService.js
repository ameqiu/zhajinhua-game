/**
 * 管理员服务模块
 * 处理交易统计、订单审核、用户管理等
 */

const { db } = require('../database/db');

class AdminService {
    async getStatistics() {
        const totalRecharge = await db.query(
            'SELECT COALESCE(SUM(amount), 0) as total FROM recharge_records WHERE status = 2'
        );
        const totalWithdraw = await db.query(
            'SELECT COALESCE(SUM(amount), 0) as total FROM withdraw_records WHERE status = 1'
        );

        const todayRecharge = await db.query(
            'SELECT COALESCE(SUM(amount), 0) as total FROM recharge_records WHERE status = 2 AND completed_at::DATE = CURRENT_DATE'
        );
        const todayWithdraw = await db.query(
            'SELECT COALESCE(SUM(amount), 0) as total FROM withdraw_records WHERE status = 1 AND processed_at::DATE = CURRENT_DATE'
        );

        const weekRecharge = await db.query(
            'SELECT COALESCE(SUM(amount), 0) as total FROM recharge_records WHERE status = 2 AND EXTRACT(WEEK FROM completed_at) = EXTRACT(WEEK FROM CURRENT_DATE) AND EXTRACT(YEAR FROM completed_at) = EXTRACT(YEAR FROM CURRENT_DATE)'
        );
        const weekWithdraw = await db.query(
            'SELECT COALESCE(SUM(amount), 0) as total FROM withdraw_records WHERE status = 1 AND EXTRACT(WEEK FROM processed_at) = EXTRACT(WEEK FROM CURRENT_DATE) AND EXTRACT(YEAR FROM processed_at) = EXTRACT(YEAR FROM CURRENT_DATE)'
        );

        const monthRecharge = await db.query(
            'SELECT COALESCE(SUM(amount), 0) as total FROM recharge_records WHERE status = 2 AND EXTRACT(YEAR FROM completed_at) = EXTRACT(YEAR FROM CURRENT_DATE) AND EXTRACT(MONTH FROM completed_at) = EXTRACT(MONTH FROM CURRENT_DATE)'
        );
        const monthWithdraw = await db.query(
            'SELECT COALESCE(SUM(amount), 0) as total FROM withdraw_records WHERE status = 1 AND EXTRACT(YEAR FROM processed_at) = EXTRACT(YEAR FROM CURRENT_DATE) AND EXTRACT(MONTH FROM processed_at) = EXTRACT(MONTH FROM CURRENT_DATE)'
        );

        const pendingRecharge = await db.query(
            'SELECT COUNT(*) as count FROM recharge_records WHERE status IN (0, 1)'
        );
        const pendingWithdraw = await db.query(
            'SELECT COUNT(*) as count FROM withdraw_records WHERE status = 0'
        );

        return {
            totalRecharge: parseFloat(totalRecharge[0].total),
            totalWithdraw: parseFloat(totalWithdraw[0].total),
            todayRecharge: parseFloat(todayRecharge[0].total),
            todayWithdraw: parseFloat(todayWithdraw[0].total),
            weekRecharge: parseFloat(weekRecharge[0].total),
            weekWithdraw: parseFloat(weekWithdraw[0].total),
            monthRecharge: parseFloat(monthRecharge[0].total),
            monthWithdraw: parseFloat(monthWithdraw[0].total),
            pendingRecharge: parseInt(pendingRecharge[0].count),
            pendingWithdraw: parseInt(pendingWithdraw[0].count)
        };
    }

    async getAllRechargeOrders(page = 1, pageSize = 20, status = null) {
        const offset = (page - 1) * pageSize;
        let whereClause = '';
        let params = [];

        if (status !== null && status !== undefined && status !== '') {
            whereClause = 'WHERE r.status = $1';
            params.push(parseInt(status));
        }

        const safeLimit = parseInt(pageSize) || 20;
        const safeOffset = parseInt(offset) || 0;
        const records = await db.query(
            `SELECT r.order_no, r.amount, r.tx_hash, r.from_address, r.status, r.confirm_count,
                    r.created_at, r.paid_at, r.completed_at, r.expired_at,
                    u.id as user_id, u.username, u.nickname
             FROM recharge_records r
             JOIN users u ON r.user_id = u.id
             ${whereClause}
             ORDER BY r.id DESC
             LIMIT ${safeLimit} OFFSET ${safeOffset}`,
            params
        );

        const countResult = await db.query(
            `SELECT COUNT(*) as total FROM recharge_records r ${whereClause}`,
            params
        );

        let pendingCount = 0;
        const pendingWhere = whereClause ? whereClause : 'WHERE r.status IN (0, 1)';
        const pendingParams = whereClause ? params : [];
        const pendingResult = await db.query(
            `SELECT COUNT(*) as count FROM recharge_records r ${pendingWhere}`,
            pendingParams
        );
        pendingCount = parseInt(pendingResult[0].count);

        const statusMap = { 0: '待支付', 1: '已支付', 2: '已完成', 3: '已取消' };
        records.forEach(r => {
            r.statusText = statusMap[r.status] || '未知';
        });

        return {
            records: records,
            total: parseInt(countResult[0].total),
            page: page,
            pageSize: pageSize,
            pendingCount: pendingCount
        };
    }

    async approveRechargeOrder(orderNo) {
        return await db.transaction(async (conn) => {
            const orders = await conn.query(
                'SELECT id, status, user_id, amount FROM recharge_records WHERE order_no = $1 FOR UPDATE',
                [orderNo]
            );

            if (orders.rows.length === 0) {
                throw new Error('订单不存在');
            }

            const order = orders.rows[0];

            if (order.status !== 0 && order.status !== 1) {
                throw new Error('订单状态不允许审核');
            }

            const rateResult = await conn.query(
                'SELECT config_value FROM system_config WHERE config_key = $1',
                ['chip_to_usdt_rate']
            );
            const rate = parseInt(rateResult.rows[0]?.config_value) || 1000;
            const chips = Math.floor(order.amount * rate);

            await conn.query(
                'UPDATE recharge_records SET status = 2, completed_at = NOW() WHERE id = $1',
                [order.id]
            );

            await conn.query(
                'UPDATE users SET chips = chips + $1, total_recharge = total_recharge + $2 WHERE id = $3',
                [chips, order.amount, order.user_id]
            );

            return {
                success: true,
                message: '充值订单已通过审核',
                chipsAdded: chips,
                userId: order.user_id
            };
        });
    }

    async rejectRechargeOrder(orderNo, remark = '') {
        const result = await db.query(
            `UPDATE recharge_records SET status = 3, admin_remark = $1 WHERE order_no = $2 AND status IN (0, 1)`,
            [remark, orderNo]
        );

        if (result.length === 0) {
            const check = await db.query('SELECT id FROM recharge_records WHERE order_no = $1 AND status IN (0, 1)', [orderNo]);
            if (check.length === 0) {
                return { success: false, message: '订单不存在或状态不允许拒绝' };
            }
        }

        return { success: true, message: '充值订单已拒绝' };
    }

    async getAllWithdrawOrders(page = 1, pageSize = 20, status = null) {
        const offset = (page - 1) * pageSize;
        let whereClause = '';
        let params = [];

        if (status !== null && status !== undefined && status !== '') {
            whereClause = 'WHERE w.status = $1';
            params.push(parseInt(status));
        }

        const wLimit = parseInt(pageSize) || 20;
        const wOffset = parseInt(offset) || 0;
        const records = await db.query(
            `SELECT w.order_no, w.amount, w.chips_amount, w.to_address, w.status, w.admin_remark,
                    w.created_at, w.processed_at,
                    u.id as user_id, u.username, u.nickname
             FROM withdraw_records w
             JOIN users u ON w.user_id = u.id
             ${whereClause}
             ORDER BY w.id DESC
             LIMIT ${wLimit} OFFSET ${wOffset}`,
            params
        );

        const countResultWithdraw = await db.query(
            `SELECT COUNT(*) as total FROM withdraw_records w ${whereClause}`,
            params
        );

        let wPendingCount = 0;
        const wPendingWhere = whereClause ? whereClause : 'WHERE w.status = 0';
        const wPendingParams = whereClause ? params : [];
        const wPendingResult = await db.query(
            `SELECT COUNT(*) as count FROM withdraw_records w ${wPendingWhere}`,
            wPendingParams
        );
        wPendingCount = parseInt(wPendingResult[0].count);

        const statusMap = { 0: '待审核', 1: '已通过', 2: '已拒绝', 3: '已取消' };
        records.forEach(r => {
            r.statusText = statusMap[r.status] || '未知';
        });

        return {
            records: records,
            total: parseInt(countResultWithdraw[0].total),
            page: page,
            pageSize: pageSize,
            pendingCount: wPendingCount
        };
    }

    async updateUserStatus(userId, status) {
        const result = await db.query(
            'UPDATE users SET status = $1 WHERE id = $2',
            [status, userId]
        );

        if (result.length === 0) {
            return { success: false, message: '用户不存在' };
        }

        const statusText = status === 0 ? '封禁' : '解封';
        return { success: true, message: `用户已${statusText}` };
    }

    async adjustChips(userId, amount) {
        const safeAmount = parseInt(amount) || 0;
        if (safeAmount < -100000000 || safeAmount > 100000000) {
            throw new Error('单次调整金额不能超过1亿');
        }
        return await db.transaction(async (conn) => {
            const userResult = await conn.query(
                'SELECT chips FROM users WHERE id = $1 FOR UPDATE',
                [userId]
            );

            if (!userResult.rows || userResult.rows.length === 0) {
                throw new Error('用户不存在');
            }

            const user = userResult.rows[0];
            const currentChips = Math.max(0, parseInt(user.chips) || 0);
            const newChips = currentChips + safeAmount;

            if (newChips < 0 || !isFinite(newChips) || newChips > 999999999999) {
                throw new Error('调整后筹码超出有效范围');
            }

            await conn.query(
                'UPDATE users SET chips = $1 WHERE id = $2',
                [newChips, userId]
            );

            return {
                success: true,
                message: '筹码调整成功',
                beforeChips: parseInt(user.chips),
                afterChips: newChips
            };
        });
    }
}

module.exports = { AdminService };
