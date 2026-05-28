/**
 * 炸金花 Pro 2.0 - 新手引导系统
 * 提供游戏规则、分步教程、操作提示等功能
 */

const TutorialSystem = {
    currentStep: 0,
    isTutorialActive: false,
    tutorialSteps: [
        {
            title: '欢迎来到炸金花',
            content: '炸金花是一款经典的扑克牌游戏，规则简单刺激。让我带您了解游戏玩法！',
            target: null,
            position: 'center'
        },
        {
            title: '游戏大厅',
            content: '这是游戏大厅。您可以创建房间邀请好友，或加入其他玩家的房间开始游戏。',
            target: '#lobby-screen',
            position: 'center'
        },
        {
            title: '创建房间',
            content: '点击"创建战场"按钮可以创建新房间。可选择场次类型和人数上限。',
            target: '.create-room-panel',
            position: 'right'
        },
        {
            title: '快速匹配',
            content: '点击"快速匹配"按钮，系统会自动为您寻找合适的房间并加入。',
            target: '.quick-match-panel',
            position: 'right'
        },
        {
            title: '准备游戏',
            content: '进入房间后，点击"准备"按钮等待其他玩家。房主可以在所有人都准备后开始游戏。',
            target: '#waiting-area',
            position: 'top'
        },
        {
            title: '游戏操作',
            content: '游戏开始后，轮到你操作时会高亮显示。可选：看牌、跟注、加注、弃牌或比牌。',
            target: '#game-controls',
            position: 'top'
        },
        {
            title: '开始游戏吧！',
            content: '现在您已了解基本操作，快去体验刺激的炸金花吧！祝您游戏愉快！',
            target: null,
            position: 'center'
        }
    ],
    
    init() {
        this.createTutorialElements();
        this.bindEvents();
        this.checkFirstVisit();
    },
    
    createTutorialElements() {
        const overlay = document.createElement('div');
        overlay.id = 'tutorial-overlay';
        overlay.className = 'tutorial-overlay hidden';
        overlay.innerHTML = `
            <div class="tutorial-backdrop"></div>
            <div class="tutorial-highlight"></div>
            <div class="tutorial-tooltip">
                <div class="tutorial-header">
                    <span class="tutorial-step-badge">步骤 <span class="step-current">1</span>/<span class="step-total">7</span></span>
                    <button class="tutorial-skip-btn" title="跳过教程">✕</button>
                </div>
                <h3 class="tutorial-title"></h3>
                <p class="tutorial-content"></p>
                <div class="tutorial-actions">
                    <button class="tutorial-btn tutorial-btn-prev">上一步</button>
                    <button class="tutorial-btn tutorial-btn-next">下一步</button>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);
        
        const rulesModal = document.createElement('div');
        rulesModal.id = 'rules-modal';
        rulesModal.className = 'rules-modal hidden';
        rulesModal.innerHTML = `
            <div class="rules-modal-content">
                <div class="rules-header">
                    <h2>📖 游戏规则</h2>
                    <button class="rules-close-btn">✕</button>
                </div>
                <div class="rules-body">
                    <div class="rules-tabs">
                        <button class="rules-tab active" data-tab="hand-types">牌型大小</button>
                        <button class="rules-tab" data-tab="operations">操作说明</button>
                        <button class="rules-tab" data-tab="rules">规则详解</button>
                        <button class="rules-tab" data-tab="tips">游戏技巧</button>
                    </div>
                    <div class="rules-content">
                        <div id="tab-hand-types" class="rules-tab-content active">
                            ${this.getHandTypesContent()}
                        </div>
                        <div id="tab-operations" class="rules-tab-content">
                            ${this.getOperationsContent()}
                        </div>
                        <div id="tab-rules" class="rules-tab-content">
                            ${this.getRulesContent()}
                        </div>
                        <div id="tab-tips" class="rules-tab-content">
                            ${this.getTipsContent()}
                        </div>
                    </div>
                </div>
            </div>
        `;
        document.body.appendChild(rulesModal);
        
        const handTypeReference = document.createElement('div');
        handTypeReference.id = 'hand-type-reference';
        handTypeReference.className = 'hand-type-reference hidden';
        handTypeReference.innerHTML = `
            <div class="hand-ref-header">
                <h4>🎴 牌型对照表</h4>
                <button class="hand-ref-close">✕</button>
            </div>
            <div class="hand-ref-body">
                ${this.getHandTypeReferenceContent()}
            </div>
        `;
        document.body.appendChild(handTypeReference);
    },
    
    getHandTypesContent() {
        return `
            <div class="hand-type-section">
                <h3>🃏 牌型大小（从小到大）</h3>
                <div class="hand-type-list">
                    <div class="hand-type-item">
                        <div class="hand-type-rank">6</div>
                        <div class="hand-type-info">
                            <h4>豹子</h4>
                            <p>三张相同点数的牌，如 AAA、KKK</p>
                            <div class="card-example">🂡🂢🂣 (AAA)</div>
                        </div>
                    </div>
                    <div class="hand-type-item">
                        <div class="hand-type-rank">5</div>
                        <div class="hand-type-info">
                            <h4>顺金（同花顺）</h4>
                            <p>三张连续点数且相同花色的牌</p>
                            <div class="card-example">♠️5♠️6♠️7 (567顺金)</div>
                        </div>
                    </div>
                    <div class="hand-type-item">
                        <div class="hand-type-rank">4</div>
                        <div class="hand-type-info">
                            <h4>金花（同花）</h4>
                            <p>三张相同花色的牌</p>
                            <div class="card-example">♥️2♥️7♥️K (金花)</div>
                        </div>
                    </div>
                    <div class="hand-type-item">
                        <div class="hand-type-rank">3</div>
                        <div class="hand-type-info">
                            <h4>顺子</h4>
                            <p>三张连续点数的牌，如 456、789</p>
                            <div class="card-example">♣️4♦️5♠️6 (456顺子)</div>
                        </div>
                    </div>
                    <div class="hand-type-item">
                        <div class="hand-type-rank">2</div>
                        <div class="hand-type-info">
                            <h4>对子</h4>
                            <p>两张相同点数的牌</p>
                            <div class="card-example">♣️K♦️K♠️3 (KK对子)</div>
                        </div>
                    </div>
                    <div class="hand-type-item">
                        <div class="hand-type-rank">1</div>
                        <div class="hand-type-info">
                            <h4>单张（散牌）</h4>
                            <p>三张牌不成对子、顺子、金花</p>
                            <div class="card-example">♣️2♦️7♠️K (单张)</div>
                        </div>
                    </div>
                </div>
                <div class="special-rules-box">
                    <h4>⚠️ 特殊规则</h4>
                    <ul>
                        <li><strong>A23</strong> 是最小的顺子</li>
                        <li><strong>235</strong> 是最小的顺金，但可以吃豹子（可选规则）</li>
                        <li>相同牌型比较最大单牌，依次往下</li>
                    </ul>
                </div>
            </div>
        `;
    },
    
    getOperationsContent() {
        return `
            <div class="operations-section">
                <h3>🎮 操作按钮说明</h3>
                <div class="operation-list">
                    <div class="operation-item">
                        <div class="operation-icon">👁️</div>
                        <div class="operation-info">
                            <h4>看牌</h4>
                            <p>查看自己的手牌。注意：<strong>看牌后下注翻倍</strong>！建议拿到好牌时再看牌。</p>
                        </div>
                    </div>
                    <div class="operation-item">
                        <div class="operation-icon">💵</div>
                        <div class="operation-info">
                            <h4>跟注</h4>
                            <p>跟随当前下注额。闷牌状态跟注1倍，看牌状态跟注2倍。</p>
                        </div>
                    </div>
                    <div class="operation-item">
                        <div class="operation-icon">📈</div>
                        <div class="operation-info">
                            <h4>加注</h4>
                            <p>提高下注倍数，可选 2/5/10/20 倍。用于施压对手或展示牌力。</p>
                        </div>
                    </div>
                    <div class="operation-item">
                        <div class="operation-icon">🏳️</div>
                        <div class="operation-info">
                            <h4>弃牌</h4>
                            <p>放弃本轮游戏，保留已下注的筹码。建议牌差时及时弃牌止损。</p>
                        </div>
                    </div>
                    <div class="operation-item">
                        <div class="operation-icon">⚔️</div>
                        <div class="operation-info">
                            <h4>比牌</h4>
                            <p>选择对手比较牌面大小。输家弃牌，赢家继续。比牌需要支付双倍筹码。</p>
                        </div>
                    </div>
                </div>
                <div class="tips-box">
                    <h4>💡 操作策略</h4>
                    <ul>
                        <li>前期可以闷牌（不看牌），增加对手心理压力</li>
                        <li>牌好时可以选择加注，快速积累底池</li>
                        <li>牌差时果断弃牌，保留筹码等待下一局</li>
                        <li>比牌要谨慎，确保自己牌力足够</li>
                    </ul>
                </div>
            </div>
        `;
    },
    
    getRulesContent() {
        return `
            <div class="rules-section">
                <h3>📋 游戏规则详解</h3>
                <div class="rule-category">
                    <h4>🎰 游戏流程</h4>
                    <ol class="rule-list">
                        <li><strong>准备阶段</strong> - 玩家点击"准备"按钮</li>
                        <li><strong>发牌</strong> - 房主点击"开始游戏"，每人发3张牌</li>
                        <li><strong>操作阶段</strong> - 玩家轮流进行操作</li>
                        <li><strong>结算</strong> - 最后剩余玩家获得底池所有筹码</li>
                    </ol>
                </div>
                <div class="rule-category">
                    <h4>💰 下注规则</h4>
                    <ul class="rule-list">
                        <li><strong>闷牌</strong>（未看牌）：下注金额 = 当前单注</li>
                        <li><strong>看牌</strong>：下注金额 = 当前单注 × 2</li>
                        <li><strong>加注最小值</strong>：闷牌时为当前单注×2，看牌时为当前单注×4</li>
                    </ul>
                </div>
                <div class="rule-category">
                    <h4>⚔️ 比牌规则</h4>
                    <ul class="rule-list">
                        <li>只有<strong>第3回合后</strong>才能比牌（如果有人闷牌）</li>
                        <li>比牌费用：闷牌1倍，看牌2倍</li>
                        <li>比牌后输家弃牌，赢家继续游戏</li>
                    </ul>
                </div>
                <div class="rule-category">
                    <h4>🤖 AI托管</h4>
                    <p>当玩家断线或操作超时时，系统会自动托管：</p>
                    <ul class="rule-list">
                        <li><strong>保守策略</strong>（断线）：自动弃牌，保护筹码</li>
                        <li><strong>激进策略</strong>（超时）：尝试跟注，避免错失良机</li>
                    </ul>
                </div>
            </div>
        `;
    },
    
    getTipsContent() {
        return `
            <div class="tips-section">
                <h3>💡 游戏技巧</h3>
                <div class="tip-level">
                    <h4>🌱 新手建议</h4>
                    <ul>
                        <li>先在新手场练习，熟悉规则</li>
                        <li>前期以看牌为主，避免盲目闷牌</li>
                        <li>筹码不足时果断弃牌，保留实力</li>
                        <li>观察其他玩家操作，学习经验</li>
                    </ul>
                </div>
                <div class="tip-level">
                    <h4>⭐ 进阶技巧</h4>
                    <ul>
                        <li>合理运用闷牌策略，迷惑对手</li>
                        <li>注意底池比例，适时比牌</li>
                        <li>控制情绪，避免连续冲动操作</li>
                        <li>记住对手操作习惯，针对性应对</li>
                    </ul>
                </div>
                <div class="tip-level">
                    <h4>👑 高手策略</h4>
                    <ul>
                        <li>计算概率，理性决策</li>
                        <li>灵活切换闷牌/看牌策略</li>
                        <li>掌握加注节奏，控制底池</li>
                        <li>观察对手筹码，制定压迫策略</li>
                    </ul>
                </div>
                <div class="warning-box">
                    <h4>⚠️ 温馨提示</h4>
                    <ul>
                        <li>游戏仅供娱乐，请勿沉迷</li>
                        <li>合理控制充值金额，量力而行</li>
                        <li>遇到问题及时联系客服</li>
                        <li>遵守游戏规则，文明游戏</li>
                    </ul>
                </div>
            </div>
        `;
    },
    
    getHandTypeReferenceContent() {
        return `
            <div class="hand-ref-grid">
                <div class="hand-ref-item top-hand">
                    <div class="hand-ref-name">豹子</div>
                    <div class="hand-ref-example">AAA / KKK</div>
                </div>
                <div class="hand-ref-item">
                    <div class="hand-ref-name">顺金</div>
                    <div class="hand-ref-example">♠️5♠️6♠️7</div>
                </div>
                <div class="hand-ref-item">
                    <div class="hand-ref-name">金花</div>
                    <div class="hand-ref-example">♥️2♥️7♥️K</div>
                </div>
                <div class="hand-ref-item">
                    <div class="hand-ref-name">顺子</div>
                    <div class="hand-ref-example">456 / 789</div>
                </div>
                <div class="hand-ref-item">
                    <div class="hand-ref-name">对子</div>
                    <div class="hand-ref-example">KK3 / 77A</div>
                </div>
                <div class="hand-ref-item bottom-hand">
                    <div class="hand-ref-name">单张</div>
                    <div class="hand-ref-example">2/7/K</div>
                </div>
            </div>
        `;
    },
    
    bindEvents() {
        const overlay = document.getElementById('tutorial-overlay');
        const nextBtn = overlay.querySelector('.tutorial-btn-next');
        const prevBtn = overlay.querySelector('.tutorial-btn-prev');
        const skipBtn = overlay.querySelector('.tutorial-skip-btn');
        
        nextBtn.addEventListener('click', () => this.nextStep());
        prevBtn.addEventListener('click', () => this.prevStep());
        skipBtn.addEventListener('click', () => this.skipTutorial());
        
        const rulesModal = document.getElementById('rules-modal');
        const rulesCloseBtn = rulesModal.querySelector('.rules-close-btn');
        rulesCloseBtn.addEventListener('click', () => this.hideRules());
        
        rulesModal.addEventListener('click', (e) => {
            if (e.target === rulesModal) {
                this.hideRules();
            }
        });
        
        const tabs = rulesModal.querySelectorAll('.rules-tab');
        tabs.forEach(tab => {
            tab.addEventListener('click', (e) => {
                const tabName = e.target.dataset.tab;
                this.switchTab(tabName);
            });
        });
        
        const handRef = document.getElementById('hand-type-reference');
        const handRefClose = handRef.querySelector('.hand-ref-close');
        handRefClose.addEventListener('click', () => this.hideHandReference());
        
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                if (this.isTutorialActive) {
                    this.skipTutorial();
                }
                this.hideRules();
                this.hideHandReference();
            }
        });
    },
    
    checkFirstVisit() {
        const hasSeenTutorial = localStorage.getItem('hasSeenTutorial');
        // 只有当 hasSeenTutorial 为 'false' 时才显示（新注册玩家）
        // 如果是 'true' 或 null（老玩家或已看过），都不显示
        if (hasSeenTutorial === 'false') {
            setTimeout(() => {
                this.startTutorial();
            }, 1500);
        }
    },
    
    startTutorial() {
        this.isTutorialActive = true;
        this.currentStep = 0;
        this.showStep();
        document.getElementById('tutorial-overlay').classList.remove('hidden');
    },
    
    showStep() {
        const step = this.tutorialSteps[this.currentStep];
        const overlay = document.getElementById('tutorial-overlay');
        const tooltip = overlay.querySelector('.tutorial-tooltip');
        const titleEl = tooltip.querySelector('.tutorial-title');
        const contentEl = tooltip.querySelector('.tutorial-content');
        const stepCurrent = tooltip.querySelector('.step-current');
        const stepTotal = tooltip.querySelector('.step-total');
        const prevBtn = tooltip.querySelector('.tutorial-btn-prev');
        const nextBtn = tooltip.querySelector('.tutorial-btn-next');
        
        titleEl.textContent = step.title;
        contentEl.textContent = step.content;
        stepCurrent.textContent = this.currentStep + 1;
        stepTotal.textContent = this.tutorialSteps.length;
        
        prevBtn.style.display = this.currentStep === 0 ? 'none' : 'inline-block';
        nextBtn.textContent = this.currentStep === this.tutorialSteps.length - 1 ? '完成' : '下一步';
        
        this.positionTooltip(step);
    },
    
    positionTooltip(step) {
        const overlay = document.getElementById('tutorial-overlay');
        const tooltip = overlay.querySelector('.tutorial-tooltip');
        const highlight = overlay.querySelector('.tutorial-highlight');
        
        // 重置transform
        tooltip.style.transform = 'none';
        
        if (step.target) {
            const targetEl = document.querySelector(step.target);
            if (targetEl) {
                const rect = targetEl.getBoundingClientRect();
                
                highlight.style.left = rect.left + 'px';
                highlight.style.top = rect.top + 'px';
                highlight.style.width = rect.width + 'px';
                highlight.style.height = rect.height + 'px';
                highlight.style.display = 'block';
                
                targetEl.classList.add('tutorial-target-highlight');
                
                const tooltipRect = tooltip.getBoundingClientRect();
                let left, top;
                
                switch(step.position) {
                    case 'right':
                        left = rect.right + 20;
                        top = rect.top + (rect.height / 2) - (tooltipRect.height / 2);
                        break;
                    case 'left':
                        left = rect.left - tooltipRect.width - 20;
                        top = rect.top + (rect.height / 2) - (tooltipRect.height / 2);
                        break;
                    case 'top':
                        left = rect.left + (rect.width / 2) - (tooltipRect.width / 2);
                        top = rect.top - tooltipRect.height - 20;
                        break;
                    case 'bottom':
                        left = rect.left + (rect.width / 2) - (tooltipRect.width / 2);
                        top = rect.bottom + 20;
                        break;
                    default:
                        left = window.innerWidth / 2 - tooltipRect.width / 2;
                        top = window.innerHeight / 2 - tooltipRect.height / 2;
                }
                
                left = Math.max(20, Math.min(left, window.innerWidth - tooltipRect.width - 20));
                top = Math.max(20, Math.min(top, window.innerHeight - tooltipRect.height - 20));
                
                tooltip.style.left = left + 'px';
                tooltip.style.top = top + 'px';
            } else {
                // 目标元素不存在时，居中显示
                highlight.style.display = 'none';
                tooltip.style.left = '50%';
                tooltip.style.top = '50%';
                tooltip.style.transform = 'translate(-50%, -50%)';
            }
        } else {
            highlight.style.display = 'none';
            tooltip.style.left = '50%';
            tooltip.style.top = '50%';
            tooltip.style.transform = 'translate(-50%, -50%)';
        }
    },
    
    nextStep() {
        if (this.currentStep < this.tutorialSteps.length - 1) {
            this.currentStep++;
            this.showStep();
        } else {
            this.completeTutorial();
        }
    },
    
    prevStep() {
        if (this.currentStep > 0) {
            this.currentStep--;
            this.showStep();
        }
    },
    
    skipTutorial() {
        this.completeTutorial();
    },
    
    completeTutorial() {
        this.isTutorialActive = false;
        localStorage.setItem('hasSeenTutorial', 'true');
        document.getElementById('tutorial-overlay').classList.add('hidden');
        
        document.querySelectorAll('.tutorial-target-highlight').forEach(el => {
            el.classList.remove('tutorial-target-highlight');
        });
        
        if (typeof showToast === 'function') {
            showToast('教程完成！祝您游戏愉快！', 'success');
        }
    },
    
    showRules() {
        document.getElementById('rules-modal').classList.remove('hidden');
    },
    
    hideRules() {
        document.getElementById('rules-modal').classList.add('hidden');
    },
    
    switchTab(tabName) {
        const tabs = document.querySelectorAll('.rules-tab');
        const contents = document.querySelectorAll('.rules-tab-content');
        
        tabs.forEach(tab => {
            tab.classList.toggle('active', tab.dataset.tab === tabName);
        });
        
        contents.forEach(content => {
            content.classList.toggle('active', content.id === `tab-${tabName}`);
        });
    },
    
    showHandReference() {
        const ref = document.getElementById('hand-type-reference');
        ref.classList.remove('hidden');
        
        const handInfo = document.getElementById('hand-info');
        if (handInfo) {
            const rect = handInfo.getBoundingClientRect();
            ref.style.left = (rect.right + 10) + 'px';
            ref.style.top = rect.top + 'px';
        }
    },
    
    hideHandReference() {
        document.getElementById('hand-type-reference').classList.add('hidden');
    },
    
    addButtonTooltips() {
        const tooltips = {
            'btn-look': '👁️ 看牌：查看手牌，看牌后下注翻倍',
            'btn-call': '💵 跟注：跟随当前下注额',
            'btn-raise': '📈 加注：提高下注倍数（2/5/10/20倍）',
            'btn-fold': '🏳️ 弃牌：放弃本轮，保留已下注筹码',
            'btn-compare': '⚔️ 比牌：选择对手比较牌面大小'
        };
        
        Object.keys(tooltips).forEach(btnId => {
            const btn = document.getElementById(btnId);
            if (btn) {
                btn.setAttribute('data-tooltip', tooltips[btnId]);
                btn.classList.add('has-tooltip');
                
                btn.addEventListener('mouseenter', (e) => {
                    this.showButtonTooltip(e.target);
                });
                
                btn.addEventListener('mouseleave', () => {
                    this.hideButtonTooltip();
                });
            }
        });
    },
    
    showButtonTooltip(target) {
        let tooltip = document.getElementById('button-tooltip');
        if (!tooltip) {
            tooltip = document.createElement('div');
            tooltip.id = 'button-tooltip';
            tooltip.className = 'button-tooltip';
            document.body.appendChild(tooltip);
        }
        
        tooltip.textContent = target.getAttribute('data-tooltip');
        
        const rect = target.getBoundingClientRect();
        tooltip.style.left = rect.left + 'px';
        tooltip.style.top = (rect.top - tooltip.offsetHeight - 10) + 'px';
        tooltip.classList.remove('hidden');
    },
    
    hideButtonTooltip() {
        const tooltip = document.getElementById('button-tooltip');
        if (tooltip) {
            tooltip.classList.add('hidden');
        }
    }
};

document.addEventListener('DOMContentLoaded', () => {
    TutorialSystem.init();
});

window.TutorialSystem = TutorialSystem;
