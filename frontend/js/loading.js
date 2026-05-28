/**
 * 炸金花 Pro 2.0 - 加载体验管理
 * 骨架屏、Loading动画、断线重连
 */

class LoadingManager {
    constructor() {
        this.overlay = null;
        this.reconnectModal = null;
        this.reconnectTimer = null;
        this.reconnectCountdown = 5;
    }
    
    showLoading(text = '加载中') {
        if (!this.overlay) {
            this.overlay = document.createElement('div');
            this.overlay.className = 'loading-overlay';
            this.overlay.innerHTML = `
                <div class="loading-spinner"></div>
                <div class="loading-text">
                    ${text}
                    <span class="loading-dots">
                        <span></span>
                        <span></span>
                        <span></span>
                    </span>
                </div>
            `;
            document.body.appendChild(this.overlay);
        } else {
            this.overlay.querySelector('.loading-text').innerHTML = `
                ${text}
                <span class="loading-dots">
                    <span></span>
                    <span></span>
                    <span></span>
                </span>
            `;
            this.overlay.classList.remove('hidden');
        }
    }
    
    hideLoading() {
        if (this.overlay) {
            this.overlay.classList.add('hidden');
        }
    }
    
    showSkeleton(type = 'room-list') {
        const container = document.getElementById('room-list');
        if (!container) return;
        
        const skeletons = {
            'room-list': this.createRoomListSkeleton(),
            'player-info': this.createPlayerInfoSkeleton(),
            'game-table': this.createGameTableSkeleton()
        };
        
        container.innerHTML = skeletons[type] || '';
    }
    
    createRoomListSkeleton() {
        let html = '';
        for (let i = 0; i < 6; i++) {
            html += `
                <div class="room-card skeleton-card">
                    <div class="skeleton skeleton-text medium"></div>
                    <div class="skeleton skeleton-text short"></div>
                    <div class="skeleton skeleton-text"></div>
                </div>
            `;
        }
        return html;
    }
    
    createPlayerInfoSkeleton() {
        return `
            <div class="skeleton-card">
                <div class="skeleton skeleton-circle" style="margin: 0 auto 15px;"></div>
                <div class="skeleton skeleton-text medium"></div>
                <div class="skeleton skeleton-text short"></div>
            </div>
        `;
    }
    
    createGameTableSkeleton() {
        return `
            <div class="skeleton-card" style="min-height: 300px;">
                <div class="skeleton skeleton-text"></div>
                <div class="skeleton skeleton-text medium"></div>
                <div class="skeleton skeleton-text short"></div>
            </div>
        `;
    }
    
    showReconnect(onRetry, onLogout) {
        if (this.reconnectModal) return;
        
        this.reconnectModal = document.createElement('div');
        this.reconnectModal.className = 'reconnect-modal';
        this.reconnectModal.innerHTML = `
            <div class="reconnect-content">
                <div class="reconnect-icon">⚠️</div>
                <h2 class="reconnect-title">连接断开</h2>
                <p class="reconnect-message">与服务器失去连接，正在尝试重连...</p>
                <div class="reconnect-timer">
                    <span id="reconnect-seconds">${this.reconnectCountdown}</span>秒后自动重连
                </div>
                <div class="reconnect-actions">
                    <button class="reconnect-btn retry" id="reconnect-retry">立即重连</button>
                    <button class="reconnect-btn logout" id="reconnect-logout">退出登录</button>
                </div>
            </div>
        `;
        
        document.body.appendChild(this.reconnectModal);
        
        const retryBtn = document.getElementById('reconnect-retry');
        const logoutBtn = document.getElementById('reconnect-logout');
        
        retryBtn.addEventListener('click', () => {
            this.stopReconnectTimer();
            if (onRetry) onRetry();
        });
        
        logoutBtn.addEventListener('click', () => {
            this.hideReconnect();
            if (onLogout) onLogout();
        });
        
        this.startReconnectTimer(onRetry);
    }
    
    startReconnectTimer(onRetry) {
        this.reconnectCountdown = 5;
        const secondsSpan = document.getElementById('reconnect-seconds');
        
        this.reconnectTimer = setInterval(() => {
            this.reconnectCountdown--;
            if (secondsSpan) {
                secondsSpan.textContent = this.reconnectCountdown;
            }
            
            if (this.reconnectCountdown <= 0) {
                this.stopReconnectTimer();
                if (onRetry) onRetry();
            }
        }, 1000);
    }
    
    stopReconnectTimer() {
        if (this.reconnectTimer) {
            clearInterval(this.reconnectTimer);
            this.reconnectTimer = null;
        }
    }
    
    hideReconnect() {
        this.stopReconnectTimer();
        if (this.reconnectModal) {
            this.reconnectModal.remove();
            this.reconnectModal = null;
        }
    }
}

const loadingManager = new LoadingManager();

function showPageLoading() {
    const pageLoading = document.createElement('div');
    pageLoading.className = 'page-loading';
    pageLoading.innerHTML = `
        <div class="page-loading-logo">🎴</div>
        <div class="loading-text" style="color: var(--text-secondary); margin-bottom: 20px;">
            炸金花 Pro 2.0
        </div>
        <div class="page-loading-bar">
            <div class="page-loading-bar-fill"></div>
        </div>
    `;
    document.body.appendChild(pageLoading);
    
    window.addEventListener('load', () => {
        setTimeout(() => {
            pageLoading.classList.add('fade-out');
            setTimeout(() => {
                pageLoading.remove();
            }, 500);
        }, 300);
    });
}

window.loadingManager = loadingManager;
window.showPageLoading = showPageLoading;
