/**
 * USDT TRC20 区块链监听脚本
 * 监听收款地址的USDT转账 - 完整实现版
 *
 * 使用 TronGrid API 进行区块链查询
 * 需要申请 TronGrid API Key: https://www.trongrid.io/
 */

require('dotenv').config({ path: __dirname + '/../.env' });

const { db } = require('../database/db');
const { RechargeService } = require('../services/rechargeService');

const rechargeService = new RechargeService();

// 配置
const CONFIG = {
    // TronGrid API 配置
    tronGridApiKey: process.env.TRONGRID_API_KEY || '',
    tronGridBaseUrl: 'https://api.trongrid.io',
    // USDT TRC20 合约地址
    usdtContractAddress: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',
    // 轮询间隔 (毫秒)
    pollInterval: 30000, // 30秒
    // 最小确认数
    minConfirmations: parseInt(process.env.REQUIRED_CONFIRMATIONS) || 15,
    // 最大重试次数
    maxRetries: 3,
    // 重试延迟 (毫秒)
    retryDelay: 5000
};

// TRC20 监听器
class TRC20Monitor {
    constructor() {
        this.isRunning = false;
        this.lastCheckedBlock = 0;
        this.processedTxHashes = new Set(); // 防止重复处理
        this.rechargeAddress = null;
    }

    // 启动监听
    async start() {
        if (this.isRunning) return;

        if (!CONFIG.tronGridApiKey) {
            console.error('[TRC20 Monitor] 错误: 未配置 TRONGRID_API_KEY 环境变量');
            console.error('[TRC20 Monitor] 请访问 https://www.trongrid.io/ 申请 API Key');
            return;
        }

        this.isRunning = true;
        console.log('[TRC20 Monitor] 启动监听...');

        // 获取收款地址
        this.rechargeAddress = await rechargeService.getRechargeAddress();
        if (!this.rechargeAddress || this.rechargeAddress.length < 20) {
            console.error('[TRC20 Monitor] 未配置收款地址，监听未启动');
            this.isRunning = false;
            return;
        }

        console.log(`[TRC20 Monitor] 监听地址: ${this.rechargeAddress}`);
        console.log(`[TRC20 Monitor] 轮询间隔: ${CONFIG.pollInterval / 1000}秒`);
        console.log(`[TRC20 Monitor] 最小确认数: ${CONFIG.minConfirmations}`);

        // 加载已处理的交易哈希（防止重启后重复处理）
        await this.loadProcessedTransactions();

        // 开始轮询
        this.pollLoop();
    }

    // 停止监听
    stop() {
        this.isRunning = false;
        console.log('[TRC20 Monitor] 监听已停止');
    }

    // 加载已处理的交易
    async loadProcessedTransactions() {
        try {
            const records = await db.query(
                'SELECT tx_hash FROM recharge_records WHERE tx_hash IS NOT NULL AND status IN (1, 2) LIMIT 1000'
            );
            records.forEach(r => {
                if (r.tx_hash) this.processedTxHashes.add(r.tx_hash);
            });
            console.log(`[TRC20 Monitor] 已加载 ${this.processedTxHashes.size} 条已处理交易记录`);
        } catch (err) {
            console.error('[TRC20 Monitor] 加载已处理交易失败:', err.message);
        }
    }

    // 轮询循环
    async pollLoop() {
        while (this.isRunning) {
            try {
                await this.checkTransactions();
            } catch (err) {
                console.error('[TRC20 Monitor] 检查交易错误:', err.message);
            }

            // 等待下一轮
            await this.sleep(CONFIG.pollInterval);
        }
    }

    // 检查交易 - 使用 TronGrid API
    async checkTransactions() {
        // 获取待处理订单
        const pendingOrders = await rechargeService.getPendingOrders();

        if (pendingOrders.length === 0) {
            return;
        }

        console.log(`[TRC20 Monitor] 检查 ${pendingOrders.length} 个待处理订单`);

        try {
            // 查询最近的交易记录
            const transactions = await this.fetchRecentTransactions();

            if (!transactions || transactions.length === 0) {
                return;
            }

            // 匹配订单和交易
            for (const order of pendingOrders) {
                const matchedTx = this.findMatchingTransaction(order, transactions);

                if (matchedTx) {
                    console.log(`[TRC20 Monitor] 匹配到订单 ${order.order_no}, 交易哈希: ${matchedTx.transaction_id}`);
                    await this.confirmTransaction(order, matchedTx);
                }
            }
        } catch (err) {
            console.error('[TRC20 Monitor] API 查询失败:', err.message);
        }
    }

    // 获取最近的交易记录
    async fetchRecentTransactions() {
        const url = `${CONFIG.tronGridBaseUrl}/v1/accounts/${this.rechargeAddress}/transactions/trc20`;

        const response = await this.fetchWithRetry(url, {
            headers: {
                'Accept': 'application/json',
                'TRON-PRO-API-KEY': CONFIG.tronGridApiKey
            }
        });

        if (!response.ok) {
            throw new Error(`TronGrid API 错误: ${response.status} ${response.statusText}`);
        }

        const data = await response.json();

        if (!data.success) {
            throw new Error(`TronGrid API 返回错误: ${data.error || '未知错误'}`);
        }

        // 过滤 USDT 转账
        return (data.data || []).filter(tx =>
            tx.token_info &&
            tx.token_info.symbol === 'USDT' &&
            tx.to === this.rechargeAddress
        );
    }

    // 带重试的 fetch
    async fetchWithRetry(url, options, retries = CONFIG.maxRetries) {
        try {
            const response = await fetch(url, options);

            // 如果是速率限制错误，等待后重试
            if (response.status === 429 && retries > 0) {
                console.log(`[TRC20 Monitor] 触发速率限制，等待 ${CONFIG.retryDelay}ms 后重试...`);
                await this.sleep(CONFIG.retryDelay);
                return this.fetchWithRetry(url, options, retries - 1);
            }

            return response;
        } catch (err) {
            if (retries > 0) {
                console.log(`[TRC20 Monitor] 请求失败，${retries} 次重试机会剩余，等待 ${CONFIG.retryDelay}ms...`);
                await this.sleep(CONFIG.retryDelay);
                return this.fetchWithRetry(url, options, retries - 1);
            }
            throw err;
        }
    }

    // 查找匹配的交易
    findMatchingTransaction(order, transactions) {
        const orderAmount = parseFloat(order.amount);
        const orderTime = new Date(order.created_at).getTime();
        const now = Date.now();

        for (const tx of transactions) {
            // 检查是否已处理过
            if (this.processedTxHashes.has(tx.transaction_id)) {
                continue;
            }

            // 解析交易金额 (USDT 有 6 位小数)
            const txAmount = parseFloat(tx.value) / 1000000;

            // 金额匹配（允许 0.01 USDT 的误差）
            const amountMatch = Math.abs(txAmount - orderAmount) < 0.01;

            // 时间匹配（交易必须在订单创建后，且不超过 24 小时）
            const txTime = tx.block_timestamp;
            const timeMatch = txTime >= orderTime && (now - txTime) < 24 * 60 * 60 * 1000;

            if (amountMatch && timeMatch) {
                return tx;
            }
        }

        return null;
    }

    // 确认交易
    async confirmTransaction(order, tx) {
        console.log(`[TRC20 Monitor] 确认交易: ${tx.transaction_id}`);

        try {
            // 查询交易详情获取确认数
            const confirmations = await this.getConfirmations(tx.transaction_id);

            const result = await rechargeService.handleRechargeCallback(
                order.order_no,
                tx.transaction_id,
                tx.from,
                confirmations
            );

            if (result.success) {
                // 标记为已处理
                this.processedTxHashes.add(tx.transaction_id);

                if (result.orderCompleted) {
                    console.log(`[TRC20 Monitor] ✅ 订单 ${order.order_no} 已完成，到账 ${result.chipsAdded} 筹码`);
                } else {
                    console.log(`[TRC20 Monitor] ⏳ 订单 ${order.order_no} 已支付，等待确认 (${result.confirmCount}/${result.requiredConfirmations})`);
                }
            } else {
                console.log(`[TRC20 Monitor] ⚠️ 订单 ${order.order_no} 处理失败: ${result.message}`);
            }
        } catch (err) {
            console.error('[TRC20 Monitor] 确认交易错误:', err.message);
        }
    }

    // 获取交易确认数
    async getConfirmations(txHash) {
        try {
            const url = `${CONFIG.tronGridBaseUrl}/v1/transactions/${txHash}`;

            const response = await this.fetchWithRetry(url, {
                headers: {
                    'Accept': 'application/json',
                    'TRON-PRO-API-KEY': CONFIG.tronGridApiKey
                }
            });

            if (!response.ok) {
                return 0;
            }

            const data = await response.json();

            if (data.success && data.data) {
                // 获取当前区块高度
                const currentBlock = await this.getCurrentBlock();
                const txBlock = data.data.block_number;

                if (currentBlock && txBlock) {
                    return Math.max(0, currentBlock - txBlock + 1);
                }
            }

            return 0;
        } catch (err) {
            console.error('[TRC20 Monitor] 获取确认数失败:', err.message);
            return 0;
        }
    }

    // 获取当前区块高度
    async getCurrentBlock() {
        try {
            const url = `${CONFIG.tronGridBaseUrl}/v1/blocks/latest`;

            const response = await this.fetchWithRetry(url, {
                headers: {
                    'Accept': 'application/json',
                    'TRON-PRO-API-KEY': CONFIG.tronGridApiKey
                }
            });

            if (!response.ok) {
                return null;
            }

            const data = await response.json();

            if (data.success && data.data && data.data.length > 0) {
                return data.data[0].block_number;
            }

            return null;
        } catch (err) {
            console.error('[TRC20 Monitor] 获取当前区块失败:', err.message);
            return null;
        }
    }

    // 工具方法：延迟
    sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }
}

// 手动确认交易（管理员命令行工具）
async function manualConfirm() {
    const readline = require('readline');
    const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout
    });

    const question = (prompt) => new Promise(resolve => rl.question(prompt, resolve));

    console.log('=== USDT充值手动确认工具 ===\n');
    console.log('⚠️ 警告: 手动确认前请确保交易真实存在并已确认！\n');

    const orderNo = await question('请输入订单号: ');
    const txHash = await question('请输入交易哈希: ');
    const fromAddress = await question('请输入付款地址: ');
    const confirmations = parseInt(await question('请输入确认数 (默认15): ')) || 15;

    // 二次确认
    console.log('\n请确认以下信息:');
    console.log(`  订单号: ${orderNo}`);
    console.log(`  交易哈希: ${txHash}`);
    console.log(`  付款地址: ${fromAddress}`);
    console.log(`  确认数: ${confirmations}`);

    const confirm = await question('\n确认提交? (yes/no): ');

    rl.close();

    if (confirm.toLowerCase() !== 'yes') {
        console.log('已取消');
        process.exit(0);
    }

    try {
        const result = await rechargeService.handleRechargeCallback(
            orderNo,
            txHash,
            fromAddress,
            confirmations
        );

        if (result.success) {
            console.log('\n✅ 处理成功:', result.message);
            if (result.orderCompleted) {
                console.log(`💰 已到账: ${result.chipsAdded} 筹码`);
            }
        } else {
            console.log('\n❌ 处理失败:', result.message);
        }
    } catch (err) {
        console.error('\n❌ 错误:', err.message);
    }

    process.exit(0);
}

// 主函数
async function main() {
    const args = process.argv.slice(2);

    if (args.includes('--manual') || args.includes('-m')) {
        // 手动确认模式
        await manualConfirm();
    } else {
        // 自动监听模式
        const monitor = new TRC20Monitor();

        // 优雅退出
        process.on('SIGINT', () => {
            console.log('\n[TRC20 Monitor] 正在关闭...');
            monitor.stop();
            process.exit(0);
        });

        await monitor.start();
    }
}

// 如果直接运行此脚本
if (require.main === module) {
    main().catch(err => {
        console.error('[TRC20 Monitor] 错误:', err);
        process.exit(1);
    });
}

module.exports = { TRC20Monitor };
