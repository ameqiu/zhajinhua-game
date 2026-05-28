const { db } = require('../database/db');
const crypto = require('crypto');

const WITHDRAW_FEE_RATE = 0.05;

function generateWithdrawOrderNo() {
    const timestamp = Date.now().toString(36).toUpperCase();
    const random = Math.random().toString(36).substring(2, 8).toUpperCase();
    return `W${timestamp}${random}`;
}

class WithdrawService {
    async createOrder(userId, amount, toAddress) {
        const configs = await db.query(
            'SELECT config_key, config_value FROM system_config WHERE config_key IN ($1, $2, $3)',
            ['min_withdraw', 'max_withdraw', 'chip_to_usdt_rate']
        );

        const config = {};
        configs.forEach(c => config[c.config_key] = c.config_value);

        const minWithdraw = parseFloat(config.min_withdraw || '10');
        const maxWithdraw = parseFloat(config.max_withdraw || '50000');
        const chipRate = parseInt(config.chip_to_usdt_rate || '1000');

        if (amount < minWithdraw) {
            return { success: false, message: `最小提现金额为 ${minWithdraw} USDT` };
        }

        if (amount > maxWithdraw) {
            return { success: false, message: `最大提现金额为 ${maxWithdraw} USDT` };
        }

        if (!toAddress || toAddress.length < 20) {
            return { success: false, message: '请输入有效的TRC20收款地址' };
        }

        if (!this.isValidTRC20Address(toAddress)) {
            return { success: false, message: 'TRC20地址格式不正确' };
        }

        const fee = parseFloat((amount * WITHDRAW_FEE_RATE).toFixed(6));
        const actualAmount = parseFloat((amount - fee).toFixed(6));
        const chipsAmount = Math.ceil(amount * chipRate);

        return await db.transaction(async (conn) => {
            const userResult = await conn.query(
                'SELECT chips FROM users WHERE id = $1 FOR UPDATE',
                [userId]
            );

            if (!userResult.rows || userResult.rows.length === 0) {
                throw new Error('用户不存在');
            }

            const user = userResult.rows[0];

            if (parseInt(user.chips) < chipsAmount) {
                return { success: false, message: '筹码不足' };
            }

            const newChips = parseInt(user.chips) - chipsAmount;
            await conn.query(
                'UPDATE users SET chips = $1 WHERE id = $2',
                [newChips, userId]
            );

            const orderNo = generateWithdrawOrderNo();
            const result = await conn.query(
                'INSERT INTO withdraw_records (user_id, order_no, amount, fee, actual_amount, chips_amount, to_address) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id',
                [userId, orderNo, amount, fee, actualAmount, chipsAmount, toAddress]
            );

            return {
                success: true,
                message: '提现申请已提交，等待审核',
                orderNo: orderNo,
                amount: amount,
                fee: fee,
                actualAmount: actualAmount,
                feeRate: WITHDRAW_FEE_RATE,
                chipsAmount: chipsAmount,
                remainingChips: newChips
            };
        });
    }

    isValidTRC20Address(address) {
        return /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address);
    }

    async getUserWithdrawRecords(userId, page = 1, pageSize = 10) {
        const offset = (page - 1) * pageSize;

        const records = await db.query(
            `SELECT order_no, amount, fee, actual_amount, chips_amount, to_address, status, admin_remark, tx_hash, created_at, processed_at
             FROM withdraw_records
             WHERE user_id = $1
             ORDER BY id DESC
             LIMIT $2 OFFSET $3`,
            [userId, pageSize, offset]
        );

        const countResult = await db.query(
            'SELECT COUNT(*) as total FROM withdraw_records WHERE user_id = $1',
            [userId]
        );

        const statusMap = { 0: '待审核', 1: '已通过', 2: '已拒绝', 3: '已取消' };
        records.forEach(r => {
            r.statusText = statusMap[r.status] || '未知';
            r.fee = r.fee || 0;
            r.actual_amount = r.actual_amount || r.amount;
        });

        return { records: records, total: parseInt(countResult[0].total), page: page, pageSize: pageSize };
    }

    async cancelOrder(userId, orderNo) {
        return await db.transaction(async (conn) => {
            const orderResult = await conn.query(
                'SELECT id, status, chips_amount FROM withdraw_records WHERE order_no = $1 AND user_id = $2 FOR UPDATE',
                [orderNo, userId]
            );

            if (!orderResult.rows || orderResult.rows.length === 0) {
                return { success: false, message: '订单不存在' };
            }

            const order = orderResult.rows[0];

            if (order.status !== 0) {
                return { success: false, message: '只能取消待审核的订单' };
            }

            await conn.query(
                'UPDATE withdraw_records SET status = 3, processed_at = NOW() WHERE id = $1',
                [order.id]
            );

            await conn.query(
                'UPDATE users SET chips = chips + $1 WHERE id = $2',
                [order.chips_amount, userId]
            );

            return { success: true, message: '提现已取消，筹码已退还' };
        });
    }

    async approveOrder(orderNo, adminRemark = '', manual = false) {
        return await db.transaction(async (conn) => {
            const orderResult = await conn.query(
                'SELECT id, status, user_id, actual_amount, to_address FROM withdraw_records WHERE order_no = $1 FOR UPDATE',
                [orderNo]
            );

            if (!orderResult.rows || orderResult.rows.length === 0) {
                return { success: false, message: '订单不存在' };
            }

            const order = orderResult.rows[0];

            if (order.status !== 0) {
                return { success: false, message: '只能审核待审核的订单' };
            }

            if (manual) {
                await conn.query(
                    'UPDATE withdraw_records SET status = 1, admin_remark = $1, processed_at = NOW() WHERE id = $2',
                    [adminRemark || '管理员手动审核通过', order.id]
                );

                await conn.query(
                    'UPDATE users SET total_withdraw = total_withdraw + $1 WHERE id = $2',
                    [order.actual_amount, order.user_id]
                );

                return {
                    success: true,
                    message: '提现已手动标记为通过'
                };
            }

            const transferResult = await this.executeTransfer(order.to_address, order.actual_amount);

            if (!transferResult.success) {
                return { success: false, message: `转账失败: ${transferResult.message}，可使用手动审核通过` };
            }

            await conn.query(
                'UPDATE withdraw_records SET status = 1, admin_remark = $1, tx_hash = $2, processed_at = NOW() WHERE id = $3',
                [adminRemark, transferResult.txHash, order.id]
            );

            await conn.query(
                'UPDATE users SET total_withdraw = total_withdraw + $1 WHERE id = $2',
                [order.actual_amount, order.user_id]
            );

            return {
                success: true,
                message: '提现已通过审核并完成转账',
                txHash: transferResult.txHash
            };
        });
    }

    async rejectOrder(orderNo, adminRemark = '') {
        return await db.transaction(async (conn) => {
            const orderResult = await conn.query(
                'SELECT id, status, user_id, chips_amount FROM withdraw_records WHERE order_no = $1 FOR UPDATE',
                [orderNo]
            );

            if (!orderResult.rows || orderResult.rows.length === 0) {
                return { success: false, message: '订单不存在' };
            }

            const order = orderResult.rows[0];

            if (order.status !== 0) {
                return { success: false, message: '只能审核待审核的订单' };
            }

            await conn.query(
                'UPDATE withdraw_records SET status = 2, admin_remark = $1, processed_at = NOW() WHERE id = $2',
                [adminRemark, order.id]
            );

            await conn.query(
                'UPDATE users SET chips = chips + $1 WHERE id = $2',
                [order.chips_amount, order.user_id]
            );

            return { success: true, message: '提现已拒绝，筹码已退还' };
        });
    }

    async executeTransfer(toAddress, amount) {
        try {
            const configs = await db.query(
                'SELECT config_key, config_value FROM system_config WHERE config_key IN ($1, $2, $3)',
                ['system_wallet_private_key', 'system_wallet_address', 'tron_grid_api_key']
            );

            const config = {};
            configs.forEach(c => config[c.config_key] = c.config_value);

            const privateKey = config.system_wallet_private_key;
            const fromAddress = config.system_wallet_address;
            const apiKey = config.tron_grid_api_key;

            if (!privateKey || !fromAddress) {
                return { success: false, message: '系统钱包未配置' };
            }

            const balanceCheck = await this.checkWalletBalance(fromAddress, apiKey);
            if (!balanceCheck.success) {
                return { success: false, message: `余额检查失败: ${balanceCheck.message}` };
            }

            if (balanceCheck.balance < amount) {
                return { success: false, message: '系统钱包余额不足' };
            }

            const transferResult = await this.transferUSDT(privateKey, fromAddress, toAddress, amount, apiKey);

            return transferResult;
        } catch (err) {
            console.error('[WithdrawService] 转账执行失败:', err);
            return { success: false, message: '转账执行失败: ' + err.message };
        }
    }

    async checkWalletBalance(address, apiKey) {
        try {
            const url = `https://api.trongrid.io/v1/accounts/${address}`;

            const response = await fetch(url, {
                headers: {
                    'Accept': 'application/json',
                    'TRON-PRO-API-KEY': apiKey
                }
            });

            if (!response.ok) {
                return { success: false, message: `API错误: ${response.status}` };
            }

            const data = await response.json();

            if (!data.success) {
                return { success: false, message: data.error || '查询失败' };
            }

            const usdtContract = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
            const trc20Tokens = data.data?.[0]?.trc20 || [];

            let balance = 0;
            for (const token of trc20Tokens) {
                if (token[usdtContract]) {
                    balance = parseFloat(token[usdtContract]) / 1000000;
                    break;
                }
            }

            return { success: true, balance };
        } catch (err) {
            return { success: false, message: err.message };
        }
    }

    async transferUSDT(privateKey, fromAddress, toAddress, amount, apiKey) {
        try {
            const TronWeb = require('@tronweb3/tronweb');

            const tronWeb = new TronWeb({
                fullHost: 'https://api.trongrid.io',
                headers: { 'TRON-PRO-API-KEY': apiKey },
                privateKey: privateKey
            });

            const contractAddress = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';

            const contract = await tronWeb.contract().at(contractAddress);

            const amountInSun = tronWeb.toSun(amount);

            const result = await contract.transfer(toAddress, amountInSun).send({
                from: fromAddress,
                feeLimit: 100000000
            });

            if (result) {
                return {
                    success: true,
                    txHash: result,
                    message: '转账成功'
                };
            } else {
                return { success: false, message: '转账失败: 无交易哈希返回' };
            }
        } catch (err) {
            console.error('[WithdrawService] TronWeb 转账失败:', err);
            return { success: false, message: '转账失败: ' + err.message };
        }
    }
}

module.exports = { WithdrawService };
