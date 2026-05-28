# 炸金花游戏服务器 Dockerfile
# 基于 Node.js 18 LTS

FROM node:18-alpine

# 设置工作目录
WORKDIR /app

# 安装必要的系统依赖
RUN apk add --no-cache curl

# 复制 package.json 和 package-lock.json
COPY backend/package*.json ./

# 安装依赖
RUN npm ci --only=production

# 复制后端代码
COPY backend/ ./

# 复制前端静态文件
COPY frontend/ ../frontend/

# 创建日志目录
RUN mkdir -p /app/logs

# 暴露端口
EXPOSE 3001

# 健康检查
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD curl -f http://localhost:3001/ || exit 1

# 启动命令
CMD ["node", "server.js"]
