/**
 * 炸金花 Pro 2.0 - UI动画增强
 * 为游戏界面添加丰富的视觉反馈
 */

(function() {
    'use strict';
    
    // 筹码变化动画
    window.animateChipsChange = function(element, change, duration = 600) {
        if (!element) return;
        
        const isIncrease = change > 0;
        const className = isIncrease ? 'chips-increase' : 'chips-decrease';
        
        element.classList.add(className);
        
        // 创建飘字指示器
        const indicator = document.createElement('div');
        indicator.className = `chips-change-indicator ${isIncrease ? 'increase' : 'decrease'}`;
        indicator.textContent = (isIncrease ? '+' : '') + change;
        element.style.position = 'relative';
        element.appendChild(indicator);
        
        setTimeout(() => {
            element.classList.remove(className);
            if (indicator.parentNode) {
                indicator.parentNode.removeChild(indicator);
            }
        }, duration);
    };
    
    // 底池更新动画
    window.animatePotUpdate = function(element, duration = 600) {
        if (!element) return;
        
        element.classList.add('updating');
        setTimeout(() => {
            element.classList.remove('updating');
        }, duration);
    };
    
    // 按钮点击动画
    window.animateButtonClick = function(button, duration = 300) {
        if (!button) return;
        
        button.classList.add('clicked');
        setTimeout(() => {
            button.classList.remove('clicked');
        }, duration);
    };
    
    // 设置按钮加载状态
    window.setButtonLoading = function(button, loading = true) {
        if (!button) return;
        
        if (loading) {
            button.classList.add('loading');
            button._originalText = button.textContent;
        } else {
            button.classList.remove('loading');
            if (button._originalText) {
                button.textContent = button._originalText;
            }
        }
    };
    
    // 扑克牌发牌动画
    window.animateCardDeal = function(cardElement, delay = 0) {
        if (!cardElement) return;
        
        setTimeout(() => {
            cardElement.classList.add('dealing');
            setTimeout(() => {
                cardElement.classList.remove('dealing');
            }, 500);
        }, delay);
    };
    
    // 扑克牌翻牌动画
    window.animateCardFlip = function(cardElement) {
        if (!cardElement) return;
        
        cardElement.classList.add('flipping');
        setTimeout(() => {
            cardElement.classList.remove('flipping');
        }, 600);
    };
    
    // 倒计时状态更新
    window.updateCountdownState = function(countdownElement, seconds, maxSeconds = 30) {
        if (!countdownElement) return;
        
        countdownElement.classList.remove('warning', 'danger');
        
        if (seconds <= 5) {
            countdownElement.classList.add('danger');
        } else if (seconds <= 10) {
            countdownElement.classList.add('warning');
        }
    };
    
    // 增强Toast显示
    const originalShowToast = window.showToast;
    window.showToast = function(message, type = 'info') {
        // 调用原始函数
        if (originalShowToast) {
            originalShowToast(message, type);
        }
        
        // 添加图标
        const toast = document.getElementById('toast');
        if (toast && !toast.querySelector('.toast-icon')) {
            const icons = {
                success: '✓',
                error: '✗',
                warning: '⚠',
                info: 'ℹ'
            };
            
            const iconSpan = document.createElement('span');
            iconSpan.className = 'toast-icon';
            iconSpan.textContent = icons[type] || icons.info;
            toast.insertBefore(iconSpan, toast.firstChild);
        }
    };
    
    // 显示牌型徽章
    window.showHandTypeBadge = function(container, handType) {
        if (!container) return;
        
        const typeNames = {
            'baozi': '豹子',
            'shunjin': '顺金',
            'jinhu': '金花',
            'shunzi': '顺子',
            'duizi': '对子',
            'danzhang': '单张'
        };
        
        const badge = document.createElement('span');
        badge.className = 'hand-type-badge';
        badge.textContent = typeNames[handType] || handType;
        
        container.innerHTML = '';
        container.appendChild(badge);
    };
    
    // 座位高亮动画
    window.highlightSeat = function(seatElement, duration = 800) {
        if (!seatElement) return;
        
        seatElement.classList.add('current-turn');
        
        // 添加脉冲效果
        const pulse = document.createElement('div');
        pulse.className = 'seat-pulse';
        pulse.style.cssText = `
            position: absolute;
            top: 0;
            left: 0;
            right: 0;
            bottom: 0;
            border: 3px solid var(--accent-cyan);
            border-radius: 50%;
            animation: pulseExpand ${duration}ms ease-out;
            pointer-events: none;
        `;
        
        seatElement.style.position = 'relative';
        seatElement.appendChild(pulse);
        
        setTimeout(() => {
            if (pulse.parentNode) {
                pulse.parentNode.removeChild(pulse);
            }
        }, duration);
    };
    
    // 添加脉冲动画CSS
    const style = document.createElement('style');
    style.textContent = `
        @keyframes pulseExpand {
            0% {
                transform: scale(1);
                opacity: 1;
            }
            100% {
                transform: scale(1.3);
                opacity: 0;
            }
        }
    `;
    document.head.appendChild(style);
    
    // 筹码数字格式化
    window.formatChips = function(chips) {
        chips = Math.floor(chips);
        if (chips >= 1000000) {
            const m = Math.floor(chips / 1000000);
            const remainder = chips % 1000000;
            if (remainder === 0) return m + 'M';
            return (chips / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
        } else if (chips >= 10000) {
            const k = Math.floor(chips / 1000);
            const remainder = chips % 1000;
            if (remainder === 0) return k + 'K';
            return (chips / 1000).toFixed(1).replace(/\.0$/, '') + 'K';
        }
        return chips.toLocaleString('zh-CN', { maximumFractionDigits: 0 });
    };
    
    // 筹码数字动画（数字滚动效果）
    window.animateNumber = function(element, targetValue, duration = 500) {
        if (!element) return;
        
        const startValue = parseInt(element.textContent.replace(/[^0-9-]/g, '')) || 0;
        const startTime = performance.now();
        const diff = targetValue - startValue;
        
        function update(currentTime) {
            const elapsed = currentTime - startTime;
            const progress = Math.min(elapsed / duration, 1);
            
            // 使用缓动函数
            const easeProgress = 1 - Math.pow(1 - progress, 3);
            const currentValue = Math.round(startValue + diff * easeProgress);
            
            element.textContent = window.formatChips(currentValue);
            
            if (progress < 1) {
                requestAnimationFrame(update);
            }
        }
        
        requestAnimationFrame(update);
    };
    
    console.log('[UI Enhance] 动画模块已加载');
})();
