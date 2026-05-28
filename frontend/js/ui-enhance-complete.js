/**
 * 炸金花 Pro 2.0 - UI增强完整功能
 * 整合音效、动画、响应式等
 */

class UIEnhanceManager {
    constructor() {
        this.soundEnabled = true;
        this.init();
    }
    
    init() {
        this.initSoundToggle();
        this.initOnlineCountAnimation();
        this.initRoomCardEffects();
        this.initQuickMatchButton();
        this.initTouchFeedback();
        this.initViewportHeight();
    }
    
    initSoundToggle() {
        const soundToggle = document.getElementById('sound-toggle');
        if (!soundToggle) return;
        
        const savedSound = localStorage.getItem('sound_enabled');
        if (savedSound !== null) {
            this.soundEnabled = savedSound === 'true';
            this.updateSoundIcon();
        }
        
        soundToggle.addEventListener('click', () => {
            this.soundEnabled = !this.soundEnabled;
            localStorage.setItem('sound_enabled', this.soundEnabled);
            this.updateSoundIcon();
            
            if (window.gameEffects && window.gameEffects.audio) {
                window.gameEffects.audio.enabled = this.soundEnabled;
            }
        });
    }
    
    updateSoundIcon() {
        const soundToggle = document.getElementById('sound-toggle');
        if (!soundToggle) return;
        
        const icon = soundToggle.querySelector('.sound-icon');
        if (icon) {
            icon.textContent = this.soundEnabled ? '🔊' : '🔇';
        }
        soundToggle.classList.toggle('muted', !this.soundEnabled);
    }
    
    initOnlineCountAnimation() {
        const onlinePlayers = document.getElementById('online-players');
        if (!onlinePlayers) return;
        
        const observer = new MutationObserver((mutations) => {
            mutations.forEach((mutation) => {
                if (mutation.type === 'childList' || mutation.type === 'characterData') {
                    const onlineCount = onlinePlayers.closest('.online-count');
                    if (onlineCount) {
                        onlineCount.classList.add('updating');
                        setTimeout(() => {
                            onlineCount.classList.remove('updating');
                        }, 500);
                    }
                }
            });
        });
        
        observer.observe(onlinePlayers, {
            childList: true,
            characterData: true,
            subtree: true
        });
    }
    
    initRoomCardEffects() {
        document.addEventListener('click', (e) => {
            const roomCard = e.target.closest('.room-card');
            if (roomCard) {
                this.playSound('click');
            }
        });
    }
    
    initQuickMatchButton() {
        const joinRoomBtn = document.getElementById('join-room-btn');
        if (!joinRoomBtn) return;
        
        joinRoomBtn.addEventListener('mouseenter', () => {
            this.playSound('hover');
        });
        
        joinRoomBtn.addEventListener('click', () => {
            this.addButtonLoadingEffect(joinRoomBtn);
        });
    }
    
    addButtonLoadingEffect(button) {
        const originalText = button.innerHTML;
        button.classList.add('loading');
        button.innerHTML = '<span>⏳ 匹配中...</span>';
        
        setTimeout(() => {
            button.classList.remove('loading');
            button.innerHTML = originalText;
        }, 2000);
    }
    
    initTouchFeedback() {
        if (!('ontouchstart' in window)) return;
        
        document.addEventListener('touchstart', (e) => {
            const target = e.target.closest('.btn-action, .btn-primary, .room-card');
            if (target) {
                target.style.transform = 'scale(0.98)';
            }
        }, { passive: true });
        
        document.addEventListener('touchend', (e) => {
            const target = e.target.closest('.btn-action, .btn-primary, .room-card');
            if (target) {
                target.style.transform = '';
            }
        }, { passive: true });
    }
    
    initViewportHeight() {
        const setVH = () => {
            const vh = window.innerHeight * 0.01;
            document.documentElement.style.setProperty('--vh', `${vh}px`);
        };
        
        setVH();
        window.addEventListener('resize', setVH);
        window.addEventListener('orientationchange', () => {
            setTimeout(setVH, 100);
        });
    }
    
    playSound(type) {
        if (!this.soundEnabled) return;
        
        if (window.gameEffects && window.gameEffects.audio) {
            window.gameEffects.audio.play(type);
        }
    }
    
    showSkeletonScreen(type) {
        if (window.loadingManager) {
            window.loadingManager.showSkeleton(type);
        }
    }
    
    updateOnlineCount(count) {
        const onlinePlayers = document.getElementById('online-players');
        if (onlinePlayers) {
            const currentValue = parseInt(onlinePlayers.textContent) || 0;
            if (currentValue !== count) {
                onlinePlayers.textContent = count;
            }
        }
    }
}

document.addEventListener('DOMContentLoaded', () => {
    window.uiEnhanceManager = new UIEnhanceManager();
});

const gameActionSounds = {
    fold: 'fold',
    look: 'look',
    call: 'chips',
    raise: 'raise',
    compare: 'compare',
    deal: 'deal',
    win: 'win',
    lose: 'lose'
};

function playGameActionSound(action) {
    const soundType = gameActionSounds[action];
    if (soundType && window.uiEnhanceManager) {
        window.uiEnhanceManager.playSound(soundType);
    }
}

function enhanceButtonActions() {
    const actionButtons = {
        'btn-fold': 'fold',
        'btn-look': 'look',
        'btn-call': 'call',
        'btn-raise': 'raise',
        'btn-compare': 'compare'
    };
    
    Object.entries(actionButtons).forEach(([buttonId, action]) => {
        const button = document.getElementById(buttonId);
        if (button) {
            button.addEventListener('click', () => {
                playGameActionSound(action);
            });
        }
    });
}

document.addEventListener('DOMContentLoaded', enhanceButtonActions);

window.playGameActionSound = playGameActionSound;
