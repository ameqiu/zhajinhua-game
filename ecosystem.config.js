/**
 * PM2 配置文件
 * 用于生产环境进程管理
 */

module.exports = {
  apps: [
    {
      name: 'zhajinhua-server',
      script: './backend/server.js',
      instances: 1, // 或使用 'max' 启用多实例
      exec_mode: 'fork', // 或 'cluster' 启用集群模式
      watch: false,
      max_memory_restart: '1G',

      // 环境变量
      env: {
        NODE_ENV: 'development',
        PORT: 3001
      },
      env_production: {
        NODE_ENV: 'production',
        PORT: 3001
      },

      // 日志配置
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      error_file: './logs/err.log',
      out_file: './logs/out.log',
      log_file: './logs/combined.log',
      time: true,

      // 自动重启配置
      autorestart: true,
      max_restarts: 10,
      min_uptime: '10s',

      // 优雅关闭
      kill_timeout: 5000,
      listen_timeout: 8000,

      // 监控
      monitoring: true,

      // 启动参数
      node_args: '--max-old-space-size=1024'
    },
    {
      name: 'zhajinhua-monitor',
      script: './backend/scripts/trc20-monitor.js',
      instances: 1,
      exec_mode: 'fork',
      watch: false,
      max_memory_restart: '512M',

      env: {
        NODE_ENV: 'production'
      },

      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      error_file: './logs/monitor-err.log',
      out_file: './logs/monitor-out.log',

      autorestart: true,
      max_restarts: 10,
      min_uptime: '10s'
    }
  ],

  // 部署配置（可选）
  deploy: {
    production: {
      user: 'deploy',
      host: ['your-server-ip'],
      ref: 'origin/main',
      repo: 'git@github.com:yourusername/zhajinhua.git',
      path: '/var/www/zhajinhua',
      'post-deploy': 'npm install && pm2 reload ecosystem.config.js --env production'
    }
  }
};
