/* ==========================================
   炸金花游戏 - 视觉引导增强脚本
   ========================================== */

class VisualGuideSystem {
    constructor() {
        this.isInitialized = false;
        this.turnAlertTimeout = null;
        this.roundProgressInterval = null;
        this.maxRounds = 20;
        this.init();
    }

    init() {
        if (this.isInitialized) return;
        this.isInitialized = true;
        
        // 禁用顶部状态栏
        // this.createStatusBar();
        this.createRoundProgress();
        // 禁用看牌指示器
        // this.createHandStatusIndicator();
        this.setupMutationObserver();
        
        console.log('[视觉引导] 系统初始化完成');
    }

    createStatusBar() {
        const existingBar = document.querySelector('.player-status-bar');
        if (existingBar) return;
        
        const statusBar = document.createElement('div');
        statusBar.className = 'player-status-bar';
        statusBar.innerHTML = `
            <div class="status-bar-item">
                <span class="status-bar-label">状态</span>
                <span class="status-bar-value status" id="status-bar-status">等待中</span>
            </div>
            <div class="status-bar-item">
                <span class="status-bar-label">我的筹码</span>
                <span class="status-bar-value chips" id="status-bar-chips">0</span>
            </div>
            <div class="status-bar-item">
                <span class="status-bar-label">看牌状态</span>
                <span class="status-bar-value not-looked" id="status-bar-looked">未看牌</span>
            </div>
            <div class="status-bar-item">
                <span class="status-bar-label">当前回合</span>
                <span class="status-bar-value" id="status-bar-round">-</span>
            </div>
        `;
        
        document.body.appendChild(statusBar);
        
        setTimeout(() => {
            this.updateStatusBar();
        }, 100);
    }

    createRoundProgress() {
        const gameArea = document.getElementById('game-area');
        if (!gameArea) return;
        
        const existingProgress = document.querySelector('.round-progress-container');
        if (existingProgress) return;
        
        const progressContainer = document.createElement('div');
        progressContainer.className = 'round-progress-container';
        progressContainer.innerHTML = `
            <div class="round-progress-bar" id="round-progress-bar" style="width: 0%"></div>
        `;
        
        gameArea.appendChild(progressContainer);
    }

    createHandStatusIndicator() {
        const existingIndicator = document.querySelector('.hand-status-indicator');
        if (existingIndicator) return;
        
        const indicator = document.createElement('div');
        indicator.className = 'hand-status-indicator not-looked';
        indicator.id = 'hand-status-indicator';
        indicator.textContent = '未看牌';
        indicator.style.display = 'none';
        
        document.body.appendChild(indicator);
    }

    updateStatusBar() {
        const myChipsEl = document.getElementById('my-chips');
        const roundCountEl = document.getElementById('round-count');
        
        const chipsValue = document.getElementById('status-bar-chips');
        const lookedValue = document.getElementById('status-bar-looked');
        const roundValue = document.getElementById('status-bar-round');
        const statusValue = document.getElementById('status-bar-status');
        
        if (chipsValue && myChipsEl) {
            chipsValue.textContent = myChipsEl.textContent;
        }
        
        if (roundValue && roundCountEl) {
            roundValue.textContent = roundCountEl.textContent || '-';
        }
        
        if (statusValue) {
            const gameControls = document.getElementById('game-controls');
            const waitingArea = document.getElementById('waiting-area');
            
            if (gameControls && !gameControls.classList.contains('hidden')) {
                statusValue.textContent = '游戏中';
                statusValue.className = 'status-bar-value status playing';
            } else if (waitingArea && !waitingArea.classList.contains('hidden')) {
                statusValue.textContent = '准备中';
                statusValue.className = 'status-bar-value status waiting';
            } else {
                statusValue.textContent = '等待中';
                statusValue.className = 'status-bar-value status waiting';
            }
        }
        
        if (lookedValue && window.gameState) {
            if (window.gameState.hasLooked) {
                lookedValue.textContent = '已看牌';
                lookedValue.className = 'status-bar-value looked';
            } else {
                lookedValue.textContent = '未看牌';
                lookedValue.className = 'status-bar-value not-looked';
            }
        }
        
        this.updateHandStatusIndicator();
    }

    updateHandStatusIndicator() {
        const indicator = document.getElementById('hand-status-indicator');
        const gameControls = document.getElementById('game-controls');
        
        if (!indicator) return;
        
        if (gameControls && !gameControls.classList.contains('hidden')) {
            indicator.style.display = 'block';
            
            if (window.gameState && window.gameState.hasLooked) {
                indicator.className = 'hand-status-indicator looked';
                indicator.textContent = '已看牌 👁️';
            } else {
                indicator.className = 'hand-status-indicator not-looked';
                indicator.textContent = '未看牌 🙈';
            }
        } else {
            indicator.style.display = 'none';
        }
    }

    updateRoundProgress(currentRound) {
        const progressBar = document.getElementById('round-progress-bar');
        if (!progressBar) return;
        
        const progress = Math.min((currentRound / this.maxRounds) * 100, 100);
        progressBar.style.width = `${progress}%`;
    }

    showTurnAlert() {
        this.hideTurnAlert();
        
        const alert = document.createElement('div');
        alert.className = 'turn-alert';
        alert.id = 'turn-alert';
        alert.textContent = '轮到你了！';
        
        document.body.appendChild(alert);
        
        this.turnAlertTimeout = setTimeout(() => {
            this.hideTurnAlert();
        }, 3000);
        
        if (window.gameEffects && window.gameEffects.shake) {
            window.gameEffects.shake.trigger('medium', 300);
        }
        
        if (window.gameEffects && window.gameEffects.audio) {
            window.gameEffects.audio.play('turn');
        }
    }

    hideTurnAlert() {
        const alert = document.getElementById('turn-alert');
        if (alert) {
            alert.remove();
        }
        
        if (this.turnAlertTimeout) {
            clearTimeout(this.turnAlertTimeout);
            this.turnAlertTimeout = null;
        }
    }

    highlightMySeat() {
        const mySeat = document.querySelector('.my-seat');
        if (!mySeat) return;
        
        mySeat.style.transform = 'scale(1.05)';
        setTimeout(() => {
            mySeat.style.transform = '';
        }, 500);
    }

    setupMutationObserver() {
        const observer = new MutationObserver((mutations) => {
            mutations.forEach((mutation) => {
                if (mutation.type === 'attributes') {
                    if (mutation.attributeName === 'class') {
                        const target = mutation.target;
                        
                        if (target.id === 'my-chips') {
                            this.updateStatusBar();
                        }
                        
                        if (target.id === 'round-count') {
                            this.updateStatusBar();
                            const roundCount = parseInt(target.textContent) || 1;
                            this.updateRoundProgress(roundCount);
                        }
                        
                        if (target.id === 'game-controls' || target.id === 'waiting-area') {
                            this.updateStatusBar();
                        }
                    }
                }
                
                if (mutation.type === 'childList') {
                    mutation.addedNodes.forEach((node) => {
                        if (node.nodeType === 1) {
                            if (node.id === 'my-cards' || node.className === 'player-cards') {
                                this.updateHandStatusIndicator();
                            }
                        }
                    });
                }
            });
        });
        
        const config = {
            attributes: true,
            childList: true,
            subtree: true,
            attributeFilter: ['class']
        };
        
        observer.observe(document.body, config);
    }

    onMyTurn() {
        this.showTurnAlert();
        this.highlightMySeat();
        this.updateStatusBar();
    }

    onLookedCards() {
        this.updateStatusBar();
        this.updateHandStatusIndicator();
        
        const cards = document.querySelectorAll('.my-seat .player-cards .card');
        cards.forEach(card => {
            card.classList.add('revealed');
        });
    }

    onRoundChanged(roundCount) {
        this.updateStatusBar();
        this.updateRoundProgress(roundCount);
    }

    onChipsUpdated() {
        this.updateStatusBar();
    }
}

let visualGuideSystem = null;

function initVisualGuideSystem() {
    if (!visualGuideSystem) {
        visualGuideSystem = new VisualGuideSystem();
        window.visualGuideSystem = visualGuideSystem;
    }
    return visualGuideSystem;
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initVisualGuideSystem);
} else {
    initVisualGuideSystem();
}

console.log('[视觉引导] 脚本加载完成');
