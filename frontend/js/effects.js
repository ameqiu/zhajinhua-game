/**
 * 炸金花 Pro 2.0 - 特效系统
 * 粒子效果、动画、震动反馈
 */

// ========== 粒子系统 ==========
class ParticleSystem {
    constructor() {
        this.canvas = document.getElementById('particle-canvas');
        this.ctx = this.canvas.getContext('2d');
        this.particles = [];
        this.isRunning = false;
        
        this.resize();
        window.addEventListener('resize', () => this.resize());
    }
    
    resize() {
        this.canvas.width = window.innerWidth;
        this.canvas.height = window.innerHeight;
    }
    
    // 创建粒子
    createParticle(x, y, type = 'normal') {
        const colors = {
            normal: ['#ffd700', '#ffed4e', '#fff'],
            win: ['#00ff88', '#4ade80', '#fff'],
            lose: ['#ff3366', '#ff6b6b', '#fff'],
            gold: ['#ffd700', '#b8860b', '#fff'],
            celebrate: ['#ffd700', '#ff3366', '#00ff88', '#00d4ff', '#9d4edd', '#ff9500']
        };
        
        const isMobileDevice = navigator.maxTouchPoints > 0 || /Mobi|Android/i.test(navigator.userAgent);
        
        const particle = {
            x,
            y,
            vx: type === 'celebrate' ? (Math.random() - 0.5) * 16 : (Math.random() - 0.5) * 4,
            vy: type === 'celebrate' ? (Math.random() - 0.5) * 16 - 2 : (Math.random() - 0.5) * 4 - 2,
            size: type === 'celebrate' ? Math.random() * 6 + 3 : Math.random() * 4 + 2,
            color: colors[type][Math.floor(Math.random() * colors[type].length)],
            alpha: 1,
            decay: type === 'celebrate' ? Math.random() * 0.01 + 0.01 : Math.random() * 0.02 + 0.01,
            gravity: 0.1,
            glow: type === 'celebrate' ? !isMobileDevice : true
        };
        
        this.particles.push(particle);
        
        if (!this.isRunning) {
            this.start();
        }
    }
    
    // 创建爆炸效果
    explode(x, y, count = 30, type = 'normal') {
        for (let i = 0; i < count; i++) {
            setTimeout(() => {
                this.createParticle(x, y, type);
            }, i * 10);
        }
    }
    
    // 创建金币雨
    coinRain(count = 50) {
        for (let i = 0; i < count; i++) {
            setTimeout(() => {
                const x = Math.random() * this.canvas.width;
                this.createParticle(x, -10, 'gold');
            }, i * 50);
        }
    }
    
    // 更新粒子
    update() {
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        
        for (let i = this.particles.length - 1; i >= 0; i--) {
            const p = this.particles[i];
            
            p.x += p.vx;
            p.y += p.vy;
            p.vy += p.gravity;
            p.alpha -= p.decay;
            
            if (p.alpha <= 0) {
                this.particles.splice(i, 1);
                continue;
            }
            
            this.ctx.save();
            this.ctx.globalAlpha = p.alpha;
            this.ctx.fillStyle = p.color;
            this.ctx.beginPath();
            this.ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            this.ctx.fill();
            
            if (p.glow !== false) {
                this.ctx.shadowBlur = 10;
                this.ctx.shadowColor = p.color;
                this.ctx.fill();
            }
            this.ctx.restore();
        }
        
        if (this.particles.length === 0) {
            this.isRunning = false;
        }
    }
    
    // 启动动画循环
    start() {
        this.isRunning = true;
        const animate = () => {
            if (!this.isRunning) return;
            this.update();
            requestAnimationFrame(animate);
        };
        animate();
    }
    
    // 清除所有粒子
    clearParticles() {
        this.particles = [];
        this.isRunning = false;
        if (this.ctx) {
            this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        }
    }
}

// ========== 震动效果 ==========
class ShakeEffect {
    constructor() {
        this.layer = document.getElementById('shake-layer');
        this.isShaking = false;
    }
    
    // 触发震动
    trigger(intensity = 'medium', duration = 500) {
        if (this.isShaking) return;
        
        const intensities = {
            light: 'shake-light',
            medium: 'shake',
            heavy: 'shake-heavy'
        };
        
        this.layer.classList.add(intensities[intensity] || 'shake');
        this.isShaking = true;
        
        // 震动反馈（如果支持）
        if (navigator.vibrate) {
            navigator.vibrate(duration);
        }
        
        setTimeout(() => {
            this.layer.classList.remove(intensities[intensity] || 'shake');
            this.isShaking = false;
        }, duration);
    }
    
    // 胜利震动
    win() {
        this.trigger('medium', 300);
        if (navigator.vibrate) {
            navigator.vibrate([100, 50, 100, 50, 200]);
        }
    }
    
    // 失败震动
    lose() {
        this.trigger('heavy', 500);
        if (navigator.vibrate) {
            navigator.vibrate([200, 100, 300]);
        }
    }
}

// ========== 卡牌动画 ==========
class CardAnimation {
    constructor() {
        this.audio = new AudioManager();
    }
    
    // 发牌动画
    dealCard(cardElement, fromX, fromY, toX, toY, delay = 0) {
        return new Promise(resolve => {
            setTimeout(() => {
                cardElement.style.transition = 'all 0.5s cubic-bezier(0.4, 0, 0.2, 1)';
                cardElement.style.transform = `translate(${toX - fromX}px, ${toY - fromY}px)`;
                
                // 播放音效
                this.audio.play('deal');
                
                setTimeout(resolve, 500);
            }, delay);
        });
    }
    
    // 翻牌动画
    flipCard(cardElement, showFront = true) {
        return new Promise(resolve => {
            cardElement.style.transition = 'transform 0.3s';
            cardElement.style.transform = 'rotateY(90deg)';
            
            setTimeout(() => {
                cardElement.classList.toggle('flipped', showFront);
                cardElement.style.transform = 'rotateY(0deg)';
                
                this.audio.play('flip');
                
                setTimeout(resolve, 300);
            }, 300);
        });
    }
    
    // 筹码飞行动画
    flyChips(fromElement, toElement, amount) {
        const fromRect = fromElement.getBoundingClientRect();
        const toRect = toElement.getBoundingClientRect();
        
        const chip = document.createElement('div');
        chip.className = 'flying-chip';
        chip.textContent = amount;
        chip.style.cssText = `
            position: fixed;
            left: ${fromRect.left + fromRect.width / 2}px;
            top: ${fromRect.top + fromRect.height / 2}px;
            background: linear-gradient(135deg, #ffd700, #b8860b);
            color: #000;
            padding: 5px 15px;
            border-radius: 20px;
            font-weight: 700;
            z-index: 1000;
            transition: all 0.8s cubic-bezier(0.4, 0, 0.2, 1);
        `;
        
        document.body.appendChild(chip);
        
        this.audio.play('chips');
        
        setTimeout(() => {
            chip.style.left = `${toRect.left + toRect.width / 2}px`;
            chip.style.top = `${toRect.top + toRect.height / 2}px`;
            chip.style.transform = 'scale(0.5)';
            chip.style.opacity = '0';
        }, 50);
        
        setTimeout(() => {
            chip.remove();
        }, 850);
    }
}

// ========== 音效管理 ==========
class AudioManager {
    constructor() {
        this.enabled = true;
        this.sounds = {};
        this.init();
    }
    
    init() {
        // 创建音效（使用 Web Audio API 生成简单音效）
        this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
        
        // 绑定音效开关
        const soundToggle = document.getElementById('sound-toggle');
        if (soundToggle) {
            soundToggle.addEventListener('click', () => {
                this.enabled = !this.enabled;
                soundToggle.classList.toggle('muted', !this.enabled);
                soundToggle.querySelector('.sound-icon').textContent = this.enabled ? '🔊' : '🔇';
            });
        }
    }
    
    // 生成音效
    createTone(frequency, duration, type = 'sine') {
        if (!this.enabled || !this.audioContext) return;
        
        const oscillator = this.audioContext.createOscillator();
        const gainNode = this.audioContext.createGain();
        
        oscillator.connect(gainNode);
        gainNode.connect(this.audioContext.destination);
        
        oscillator.frequency.value = frequency;
        oscillator.type = type;
        
        gainNode.gain.setValueAtTime(0.3, this.audioContext.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, this.audioContext.currentTime + duration);
        
        oscillator.start(this.audioContext.currentTime);
        oscillator.stop(this.audioContext.currentTime + duration);
    }
    
    // 播放音效
    play(soundName) {
        if (!this.enabled) return;
        
        // 确保音频上下文已启动
        if (this.audioContext.state === 'suspended') {
            this.audioContext.resume();
        }
        
        switch (soundName) {
            case 'deal':
                this.createTone(800, 0.1);
                break;
            case 'flip':
                this.createTone(600, 0.15);
                break;
            case 'chips':
                this.createTone(400, 0.1);
                setTimeout(() => this.createTone(500, 0.1), 50);
                break;
            case 'win':
                this.createTone(523.25, 0.2); // C5
                setTimeout(() => this.createTone(659.25, 0.2), 100); // E5
                setTimeout(() => this.createTone(783.99, 0.4), 200); // G5
                break;
            case 'lose':
                this.createTone(300, 0.3);
                setTimeout(() => this.createTone(250, 0.4), 150);
                break;
            case 'click':
                this.createTone(1000, 0.05);
                break;
            case 'alert':
                this.createTone(880, 0.1);
                setTimeout(() => this.createTone(880, 0.1), 150);
                break;
            case 'look':
                this.createTone(500, 0.15);
                setTimeout(() => this.createTone(700, 0.1), 100);
                break;
            case 'compare':
                this.createTone(600, 0.1);
                setTimeout(() => this.createTone(800, 0.1), 80);
                setTimeout(() => this.createTone(1000, 0.15), 160);
                break;
            case 'fold':
                this.createTone(300, 0.2);
                break;
            case 'raise':
                this.createTone(440, 0.1);
                setTimeout(() => this.createTone(550, 0.1), 50);
                setTimeout(() => this.createTone(660, 0.15), 100);
                break;
        }
    }
}

// ========== 数字滚动动画 ==========
function animateNumber(element, from, to, duration = 1000) {
    const start = performance.now();
    const diff = to - from;
    
    function update(currentTime) {
        const elapsed = currentTime - start;
        const progress = Math.min(elapsed / duration, 1);
        
        // 缓动函数
        const easeOutQuart = 1 - Math.pow(1 - progress, 4);
        const current = Math.floor(from + diff * easeOutQuart);
        
        element.textContent = current.toLocaleString('zh-CN', { maximumFractionDigits: 0 });
        
        if (progress < 1) {
            requestAnimationFrame(update);
        }
    }
    
    requestAnimationFrame(update);
}

// ========== 初始化 ==========
let particleSystem, shakeEffect, cardAnimation, audioManager;

document.addEventListener('DOMContentLoaded', () => {
    particleSystem = new ParticleSystem();
    shakeEffect = new ShakeEffect();
    cardAnimation = new CardAnimation();
    audioManager = new AudioManager();
    
    // 暴露到全局
    window.gameEffects = {
        particles: particleSystem,
        shake: shakeEffect,
        cards: cardAnimation,
        audio: audioManager,
        animateNumber
    };
});
