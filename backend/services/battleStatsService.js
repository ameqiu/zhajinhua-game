/**
 * 战绩统计服务
 * 记录和统计玩家游戏数据
 */

const { db } = require('../database/db');

class BattleStatsService {
    async initUserStats(userId) {
        const existing = await db.query(
            'SELECT id FROM battle_stats WHERE user_id = $1',
            [userId]
        );

        if (existing.length === 0) {
            await db.query(
                'INSERT INTO battle_stats (user_id) VALUES ($1)',
                [userId]
            );
        }
    }

    async recordGameResult(userId, isWin, profit, roomId, handType = null, pot = 0) {
        await this.initUserStats(userId);

        const safeProfit = Math.max(-999999999, Math.min(999999999, parseInt(profit) || 0));

        const statsResult = await db.query(
            'SELECT * FROM battle_stats WHERE user_id = $1',
            [userId]
        );

        const stats = statsResult[0];

        const totalGames = stats.total_games + 1;
        const winGames = isWin ? stats.win_games + 1 : stats.win_games;
        const loseGames = !isWin ? stats.lose_games + 1 : stats.lose_games;
        const totalProfit = Math.max(-999999999, Math.min(999999999, (stats.total_profit || 0) + safeProfit));
        const maxWin = isWin ? Math.max(stats.max_win || 0, safeProfit) : (stats.max_win || 0);
        const maxLose = !isWin ? Math.max(stats.max_lose || 0, Math.abs(safeProfit)) : (stats.max_lose || 0);
        const winRate = totalGames > 0 ? (winGames / totalGames * 100) : 0;
        const avgProfit = totalGames > 0 ? (totalProfit / totalGames) : 0;

        let currentStreak = 0;
        let maxWinStreak = stats.max_win_streak || 0;
        if (isWin) {
            currentStreak = (stats.current_streak || 0) + 1;
            maxWinStreak = Math.max(maxWinStreak, currentStreak);
        } else {
            currentStreak = 0;
        }

        await db.query(
            `UPDATE battle_stats 
             SET total_games = $1, 
                 win_games = $2, 
                 lose_games = $3, 
                 total_profit = $4, 
                 max_win = $5, 
                 max_lose = $6, 
                 win_rate = $7, 
                 avg_profit = $8,
                 current_streak = $9,
                 max_win_streak = $10,
                 updated_at = NOW()
             WHERE user_id = $11`,
            [totalGames, winGames, loseGames, totalProfit, maxWin, maxLose, winRate, avgProfit, currentStreak, maxWinStreak, userId]
        );

        try {
            await db.query(
                `INSERT INTO game_records (user_id, room_id, action, amount, pot, hand_type, created_at)
                 VALUES ($1, $2, $3, $4, $5, $6, NOW())`,
                [userId, roomId || '', isWin ? 'win' : 'lose', safeProfit, parseInt(pot) || 0, handType || null]
            );
        } catch (err) {
            console.error(`[战绩] 写入game_records失败:`, err.message);
        }

        console.log(`[战绩] 用户 ${userId} ${isWin ? '胜利' : '失败'}, 盈亏: ${safeProfit}, 胜率: ${winRate.toFixed(1)}%`);

        return {
            success: true,
            stats: {
                totalGames,
                winGames,
                loseGames,
                winRate,
                avgProfit,
                maxWinStreak
            }
        };
    }

    async getUserStats(userId) {
        await this.initUserStats(userId);

        const statsResult = await db.query(
            'SELECT * FROM battle_stats WHERE user_id = $1',
            [userId]
        );

        const stats = statsResult[0];

        return {
            success: true,
            stats: {
                totalGames: stats.total_games,
                winGames: stats.win_games,
                loseGames: stats.lose_games,
                totalProfit: stats.total_profit,
                maxWin: stats.max_win,
                maxLose: stats.max_lose,
                winRate: parseFloat(stats.win_rate),
                avgProfit: parseFloat(stats.avg_profit),
                currentStreak: stats.current_streak || 0,
                maxWinStreak: stats.max_win_streak || 0
            }
        };
    }

    async getRecentGames(userId, limit = 10) {
        const records = await db.query(
            `SELECT 
                gr.room_id,
                gr.action,
                gr.amount,
                gr.pot,
                gr.hand_type,
                gr.created_at,
                bs.total_profit
             FROM game_records gr
             LEFT JOIN battle_stats bs ON gr.user_id = bs.user_id
             WHERE gr.user_id = $1 
             ORDER BY gr.created_at DESC 
             LIMIT $2`,
            [userId, limit]
        );

        return {
            success: true,
            records
        };
    }

    async getLeaderboard(type = 'winRate', limit = 10) {
        const validOrderFields = {
            'winRate': 'win_rate DESC',
            'totalProfit': 'total_profit DESC',
            'totalGames': 'total_games DESC'
        };

        const orderBy = validOrderFields[type] || validOrderFields['winRate'];

        const leaderboard = await db.query(
            `SELECT
                u.username,
                u.nickname,
                b.total_games,
                b.win_games,
                b.win_rate,
                b.total_profit,
                b.max_win
             FROM battle_stats b
             INNER JOIN users u ON b.user_id = u.id
             WHERE b.total_games >= 10
             ORDER BY ${orderBy}
             LIMIT $1`,
            [limit]
        );

        return {
            success: true,
            leaderboard
        };
    }
}

module.exports = { BattleStatsService };
