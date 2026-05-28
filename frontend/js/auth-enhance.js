/**
 * 炸金花 Pro 2.0 - 登录页面增强功能
 * 密码显示/隐藏、记住密码等
 */

document.addEventListener('DOMContentLoaded', function() {
    initPasswordToggle();
    initRememberPassword();
    initFormAnimations();
});

function initPasswordToggle() {
    const toggleButtons = document.querySelectorAll('.toggle-password');
    
    toggleButtons.forEach(button => {
        button.addEventListener('click', function() {
            const targetId = this.getAttribute('data-target');
            const input = document.getElementById(targetId);
            
            if (input) {
                if (input.type === 'password') {
                    input.type = 'text';
                    this.textContent = '🙈';
                    this.style.opacity = '1';
                } else {
                    input.type = 'password';
                    this.textContent = '👁️';
                    this.style.opacity = '0.6';
                }
            }
        });
    });
}

function initRememberPassword() {
    const rememberCheckbox = document.getElementById('remember-password');
    const usernameInput = document.getElementById('login-username');
    const passwordInput = document.getElementById('login-password');
    
    if (!rememberCheckbox || !usernameInput || !passwordInput) return;
    
    const savedUsername = localStorage.getItem('remembered_username');
    const savedPassword = localStorage.getItem('remembered_password');
    
    if (savedUsername && savedPassword) {
        usernameInput.value = savedUsername;
        passwordInput.value = savedPassword;
        rememberCheckbox.checked = true;
    }
    
    const loginForm = document.getElementById('login-form');
    if (loginForm) {
        const loginButton = document.getElementById('btn-login');
        if (loginButton) {
            loginButton.addEventListener('click', function() {
                if (rememberCheckbox.checked) {
                    localStorage.setItem('remembered_username', usernameInput.value);
                    localStorage.setItem('remembered_password', passwordInput.value);
                } else {
                    localStorage.removeItem('remembered_username');
                    localStorage.removeItem('remembered_password');
                }
            });
        }
    }
}

function initFormAnimations() {
    const inputs = document.querySelectorAll('.form-group input');
    
    inputs.forEach(input => {
        input.addEventListener('focus', function() {
            this.parentElement.classList.add('input-focused');
            const icon = this.parentElement.querySelector('.input-icon');
            if (icon) {
                icon.style.opacity = '1';
                icon.style.transform = 'translateY(-50%) scale(1.1)';
            }
        });
        
        input.addEventListener('blur', function() {
            this.parentElement.classList.remove('input-focused');
            const icon = this.parentElement.querySelector('.input-icon');
            if (icon) {
                icon.style.opacity = '0.5';
                icon.style.transform = 'translateY(-50%) scale(1)';
            }
        });
        
        input.addEventListener('input', function() {
            if (this.value.length > 0) {
                this.classList.add('has-value');
            } else {
                this.classList.remove('has-value');
            }
        });
    });
    
    const authButtons = document.querySelectorAll('.btn-auth');
    authButtons.forEach(button => {
        button.addEventListener('click', function(e) {
            const ripple = document.createElement('span');
            ripple.className = 'btn-ripple';
            ripple.style.cssText = `
                position: absolute;
                border-radius: 50%;
                background: rgba(255, 255, 255, 0.4);
                transform: scale(0);
                animation: ripple 0.6s linear;
                pointer-events: none;
            `;
            
            const rect = this.getBoundingClientRect();
            const size = Math.max(rect.width, rect.height);
            ripple.style.width = ripple.style.height = size + 'px';
            ripple.style.left = (e.clientX - rect.left - size / 2) + 'px';
            ripple.style.top = (e.clientY - rect.top - size / 2) + 'px';
            
            this.style.position = 'relative';
            this.style.overflow = 'hidden';
            this.appendChild(ripple);
            
            setTimeout(() => ripple.remove(), 600);
        });
    });
}

const style = document.createElement('style');
style.textContent = `
    @keyframes ripple {
        to {
            transform: scale(4);
            opacity: 0;
        }
    }
    
    .input-wrapper.input-focused {
        transform: scale(1.02);
    }
    
    .input-wrapper {
        transition: transform 0.3s ease;
    }
    
    .input-icon {
        transition: all 0.3s ease;
    }
`;
document.head.appendChild(style);
