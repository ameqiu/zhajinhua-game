/**
 * USDT充值服务模块
 * 处理TRC20充值订单创建、查询、回调等
 */

const { db } = require('../database/db');
const crypto = require('crypto');

function generateOrderNo() {
    const timestamp = Date.now().toString(36).toUpperCase();
    const random = Math.random().toString(36).substring(2, 8).toUpperCase();
    return `R${timestamp}${random}`;
}

class RechargeService {
    async createOrder(userId, amount) {
        const configs = await db.query(
            'SELECT config_key, config_value FROM system_config WHERE config_key IN ($1, $2, $3, $4)',
            ['usdt_trc20_address', 'min_recharge', 'max_recharge', 'recharge_expire_minutes']
        );

        const config = {};
        configs.forEach(c => config[c.config_key] = c.config_value);

        if (!config.usdt_trc20_address || config.usdt_trc20_address.length < 20) {
            return { success: false, message: '充值系统维护中，请稍后再试' };
        }

        const minAmount = parseFloat(config.min_recharge) || 10;
        const maxAmount = parseFloat(config.max_recharge) || 10000;

        if (amount < minAmount) {
            return { success: false, message: `最小充值金额为 ${minAmount} USDT` };
        }

        if (amount > maxAmount) {
            return { success: false, message: `最大充值金额为 ${maxAmount} USDT` };
        }

        const pendingOrders = await db.query(
            'SELECT id FROM recharge_records WHERE user_id = $1 AND status = 0 AND expired_at > NOW()',
            [userId]
        );

        if (pendingOrders.length > 0) {
            return { success: false, message: '您有未完成的充值订单，请先完成或等待过期' };
        }

        const orderNo = generateOrderNo();
        const expireMinutes = parseInt(config.recharge_expire_minutes) || 30;
        const expiredAt = new Date(Date.now() + expireMinutes * 60 * 1000);

        const result = await db.query(
            'INSERT INTO recharge_records (user_id, order_no, amount, to_address, expired_at) VALUES ($1, $2, $3, $4, $5) RETURNING id',
            [userId, orderNo, amount, config.usdt_trc20_address, expiredAt]
        );

        return {
            success: true,
            message: '订单创建成功',
            orderId: result[0].id,
            orderNo: orderNo,
            amount: amount,
            address: config.usdt_trc20_address,
            expiredAt: expiredAt.getTime(),
            qrCode: this.generateQRCode(config.usdt_trc20_address, amount)
        };
    }

    async getUserRechargeRecords(userId, page = 1, pageSize = 10) {
        const offset = (page - 1) * pageSize;

        const records = await db.query(
            `SELECT order_no, amount, tx_hash, status, confirm_count, 
                    created_at, paid_at, completed_at 
             FROM recharge_records 
             WHERE user_id = $1 
             ORDER BY id DESC 
             LIMIT $2 OFFSET $3`,
            [userId, pageSize, offset]
        );

        const countResult = await db.query(
            'SELECT COUNT(*) as total FROM recharge_records WHERE user_id = $1',
            [userId]
        );

        const statusMap = {
            0: '待支付',
            1: '已支付',
            2: '已完成',
            3: '已取消'
        };

        records.forEach(r => {
            r.statusText = statusMap[r.status] || '未知';
        });

        return {
            records: records,
            total: parseInt(countResult[0].total),
            page: page,
            pageSize: pageSize
        };
    }

    async getOrderDetail(orderNo) {
        const orders = await db.query(
            `SELECT r.*, u.username 
             FROM recharge_records r 
             JOIN users u ON r.user_id = u.id 
             WHERE r.order_no = $1`,
            [orderNo]
        );

        if (orders.length === 0) {
            return null;
        }

        return orders[0];
    }

    async handleRechargeCallback(orderNo, txHash, fromAddress, confirmCount) {
        return await db.transaction(async (conn) => {
            const orders = await conn.query(
                'SELECT * FROM recharge_records WHERE order_no = $1 FOR UPDATE',
                [orderNo]
            );

            if (orders.rows.length === 0) {
                throw new Error('订单不存在');
            }

            const order = orders.rows[0];

            if (order.status !== 0) {
                return { success: true, message: '订单已处理' };
            }

            if (new Date() > new Date(order.expired_at)) {
                await conn.query(
                    'UPDATE recharge_records SET status = 3 WHERE id = $1',
                    [order.id]
                );
                throw new Error('订单已过期');
            }

            const configResult = await conn.query(
                'SELECT config_value FROM system_config WHERE config_key = $1',
                ['required_confirmations']
            );
            const requiredConfirmations = parseInt(configResult.rows[0]?.config_value) || 15;

            await conn.query(
                'UPDATE recharge_records SET tx_hash = $1, from_address = $2, confirm_count = $3 WHERE id = $4',
                [txHash, fromAddress, confirmCount, order.id]
            );

            if (confirmCount >= requiredConfirmations) {
                const rateResult = await conn.query(
                    'SELECT config_value FROM system_config WHERE config_key = $1',
                    ['chip_to_usdt_rate']
                );
                const rate = parseInt(rateResult.rows[0]?.config_value) || 1000;
                const chips = Math.floor(order.amount * rate);

                await conn.query(
                    `UPDATE recharge_records 
                     SET status = 2, completed_at = NOW() 
                     WHERE id = $1`,
                    [order.id]
                );

                await conn.query(
                    'UPDATE users SET chips = chips + $1, total_recharge = total_recharge + $2 WHERE id = $3',
                    [chips, order.amount, order.user_id]
                );

                return {
                    success: true,
                    message: '充值完成',
                    orderCompleted: true,
                    chipsAdded: chips
                };
            } else {
                await conn.query(
                    'UPDATE recharge_records SET status = 1, paid_at = NOW() WHERE id = $1',
                    [order.id]
                );

                return {
                    success: true,
                    message: '已支付，等待确认',
                    orderCompleted: false,
                    confirmCount: confirmCount,
                    requiredConfirmations: requiredConfirmations
                };
            }
        });
    }

    async cancelOrder(userId, orderNo) {
        const result = await db.query(
            `UPDATE recharge_records 
             SET status = 3 
             WHERE order_no = $1 AND user_id = $2 AND status = 0`,
            [orderNo, userId]
        );

        return { success: true, message: '订单已取消' };
    }

    generateQRCode(address, amount) {
        const uri = `tron:${address}?amount=${amount}&token=USDT`;
        return {
            address: address,
            amount: amount,
            uri: uri,
            qrData: uri
        };
    }

    async getRechargeAddress() {
        const configs = await db.query(
            'SELECT config_value FROM system_config WHERE config_key = $1',
            ['usdt_trc20_address']
        );

        if (configs.length === 0 || !configs[0].config_value) {
            return null;
        }

        return configs[0].config_value;
    }

    async setRechargeAddress(address) {
        const result = await db.query(
            'UPDATE system_config SET config_value = $1 WHERE config_key = $2',
            [address, 'usdt_trc20_address']
        );
        if (result.length === 0) {
            console.log('[RechargeService] UPDATE usdt_trc20_address 无更新，尝试 INSERT');
            const insertResult = await db.query(
                'INSERT INTO system_config (config_key, config_value, description) VALUES ($1, $2, $3) ON CONFLICT (config_key) DO NOTHING',
                ['usdt_trc20_address', address, 'USDT TRC20收款地址']
            );
            if (insertResult.length === 0) {
                console.log('[RechargeService] INSERT 失败，可能是重复键');
                const checkResult = await db.query(
                    'SELECT config_value FROM system_config WHERE config_key = $1',
                    ['usdt_trc20_address']
                );
                if (checkResult.length > 0 && checkResult[0].config_value === address) {
                    console.log('[RechargeService] 配置已存在且值相同，视为成功');
                    return { success: true, message: '收款地址设置成功' };
                }
                return { success: false, message: '设置失败，配置项冲突' };
            }
        }
        return { success: true, message: '收款地址设置成功' };
    }

    async getPendingOrders() {
        const orders = await db.query(
            `SELECT order_no, amount, to_address, created_at 
             FROM recharge_records 
             WHERE status IN (0, 1) AND expired_at > NOW()
             ORDER BY id ASC`
        );
        return orders;
    }
}

module.exports = { RechargeService };
