// Initialize Socket.IO connection
const socket = io();

// Global variables
let accounts = [];
let currentAccountId = null;

// DOM elements
const loginModal = document.getElementById('loginModal');
const dashboard = document.getElementById('dashboard');
const loginForm = document.getElementById('loginForm');
const loginError = document.getElementById('loginError');
const logoutBtn = document.getElementById('logoutBtn');
const addAccountBtn = document.getElementById('addAccountBtn');
const addAccountModal = document.getElementById('addAccountModal');
const addAccountForm = document.getElementById('addAccountForm');
const closeAddModal = document.getElementById('closeAddModal');
const cancelAddBtn = document.getElementById('cancelAddBtn');
const qrCodeSection = document.getElementById('qrCodeSection');
const qrCodeImage = document.getElementById('qrCodeImage');
const connectionStatus = document.getElementById('connectionStatus');
const statusIcon = document.getElementById('statusIcon');
const statusText = document.getElementById('statusText');
const accountsList = document.getElementById('accountsList');

// Edit modal elements
const editAccountModal = document.getElementById('editAccountModal');
const editAccountForm = document.getElementById('editAccountForm');
const closeEditModal = document.getElementById('closeEditModal');
const cancelEditBtn = document.getElementById('cancelEditBtn');
const editAccountId = document.getElementById('editAccountId');
const editAccountName = document.getElementById('editAccountName');
const editWebhookUrl = document.getElementById('editWebhookUrl');

// Delete modal elements
const deleteModal = document.getElementById('deleteModal');
const cancelDeleteBtn = document.getElementById('cancelDeleteBtn');
const confirmDeleteBtn = document.getElementById('confirmDeleteBtn');

// Check authentication status on page load
async function checkAuthStatus() {
    try {
        const response = await fetch('/api/auth-status');
        const data = await response.json();
        
        if (data.authenticated) {
            showDashboard();
            loadAccounts();
        } else {
            showLoginModal();
        }
    } catch (error) {
        console.error('Error checking auth status:', error);
        showLoginModal();
    }
}

// Show login modal
function showLoginModal() {
    loginModal.classList.remove('hidden');
    dashboard.classList.add('hidden');
}

// Show dashboard
function showDashboard() {
    loginModal.classList.add('hidden');
    dashboard.classList.remove('hidden');
}

// Handle login form submission
loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const password = document.getElementById('password').value;
    
    try {
        const response = await fetch('/api/login', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ password })
        });
        
        const data = await response.json();
        
        if (data.success) {
            showDashboard();
            loadAccounts();
            loginForm.reset();
            loginError.classList.add('hidden');
        } else {
            showLoginError(data.error || 'Invalid password');
        }
    } catch (error) {
        console.error('Login error:', error);
        showLoginError('Login failed. Please try again.');
    }
});

// Show login error
function showLoginError(message) {
    loginError.textContent = message;
    loginError.classList.remove('hidden');
}

// Handle logout
logoutBtn.addEventListener('click', async () => {
    try {
        await fetch('/api/logout', { method: 'POST' });
        showLoginModal();
    } catch (error) {
        console.error('Logout error:', error);
    }
});

// Load accounts
async function loadAccounts() {
    try {
        const response = await fetch('/api/accounts');
        const data = await response.json();
        
        if (Array.isArray(data)) {
            accounts = data;
            renderAccounts();
            updateStats();
        }
    } catch (error) {
        console.error('Error loading accounts:', error);
    }
}

// Render accounts list
function renderAccounts() {
    if (accounts.length === 0) {
        accountsList.innerHTML = `
            <div class="text-center py-8">
                <i class="fas fa-users text-4xl text-gray-400 mb-4"></i>
                <p class="text-gray-500">No WhatsApp accounts found</p>
                <p class="text-sm text-gray-400 mt-2">Click "Add Account" to get started</p>
            </div>
        `;
        return;
    }
    
    accountsList.innerHTML = accounts.map(account => `
        <div class="bg-gray-50 rounded-lg p-6 border" data-account-id="${account.id}">
            <div class="flex items-center justify-between">
                <div class="flex items-center space-x-4">
                    <div class="flex-shrink-0">
                        <div class="w-12 h-12 bg-blue-100 rounded-full flex items-center justify-center">
                            <i class="fas fa-whatsapp text-blue-600 text-xl"></i>
                        </div>
                    </div>
                    <div>
                        <h3 class="text-lg font-semibold text-gray-900">${account.name}</h3>
                        <p class="text-sm text-gray-500">${account.webhook_url}</p>
                        <div class="flex items-center mt-2">
                            <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${getStatusColor(account.status)}">
                                <i class="fas ${getStatusIcon(account.status)} mr-1"></i>
                                ${getStatusText(account.status)}
                            </span>
                            ${account.isConnected ? 
                                '<span class="ml-2 inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800"><i class="fas fa-wifi mr-1"></i>Connected</span>' : 
                                ''
                            }
                        </div>
                    </div>
                </div>
                <div class="flex items-center space-x-2">
                    ${account.status === 'pending' ? 
                        `<button onclick="initializeAccount('${account.id}')" class="text-blue-600 hover:text-blue-800">
                            <i class="fas fa-qrcode mr-1"></i>Scan QR
                        </button>` : 
                        ''
                    }
                    <button onclick="editAccount('${account.id}')" class="text-gray-600 hover:text-gray-800">
                        <i class="fas fa-edit"></i>
                    </button>
                    <button onclick="deleteAccount('${account.id}')" class="text-red-600 hover:text-red-800">
                        <i class="fas fa-trash"></i>
                    </button>
                </div>
            </div>
        </div>
    `).join('');
}

// Get status color
function getStatusColor(status) {
    switch (status) {
        case 'connected': return 'bg-green-100 text-green-800';
        case 'pending': return 'bg-yellow-100 text-yellow-800';
        case 'failed': return 'bg-red-100 text-red-800';
        case 'disconnected': return 'bg-gray-100 text-gray-800';
        default: return 'bg-gray-100 text-gray-800';
    }
}

// Get status icon
function getStatusIcon(status) {
    switch (status) {
        case 'connected': return 'fa-check-circle';
        case 'pending': return 'fa-clock';
        case 'failed': return 'fa-exclamation-triangle';
        case 'disconnected': return 'fa-times-circle';
        default: return 'fa-question-circle';
    }
}

// Get status text
function getStatusText(status) {
    switch (status) {
        case 'connected': return 'Connected';
        case 'pending': return 'Pending';
        case 'failed': return 'Failed';
        case 'disconnected': return 'Disconnected';
        default: return 'Unknown';
    }
}

// Update stats
function updateStats() {
    const total = accounts.length;
    const connected = accounts.filter(a => a.status === 'connected').length;
    const pending = accounts.filter(a => a.status === 'pending').length;
    const failed = accounts.filter(a => a.status === 'failed').length;
    
    document.getElementById('totalAccounts').textContent = total;
    document.getElementById('connectedAccounts').textContent = connected;
    document.getElementById('pendingAccounts').textContent = pending;
    document.getElementById('failedAccounts').textContent = failed;
}

// Initialize account (trigger QR scan)
function initializeAccount(accountId) {
    socket.emit('initialize-account', accountId);
}

// Add account modal handlers
addAccountBtn.addEventListener('click', () => {
    addAccountModal.classList.remove('hidden');
    addAccountForm.reset();
    qrCodeSection.classList.add('hidden');
    connectionStatus.classList.add('hidden');
});

closeAddModal.addEventListener('click', () => {
    addAccountModal.classList.add('hidden');
});

cancelAddBtn.addEventListener('click', () => {
    addAccountModal.classList.add('hidden');
});

// Handle add account form submission
addAccountForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const formData = new FormData(addAccountForm);
    const accountData = {
        name: formData.get('name'),
        webhook_url: formData.get('webhook_url')
    };
    
    try {
        const response = await fetch('/api/accounts', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(accountData)
        });
        
        const data = await response.json();
        
        if (data.success) {
            // Show QR code section
            qrCodeSection.classList.remove('hidden');
            qrCodeImage.src = data.qrCode;
            currentAccountId = data.account.id;
            
            // Update button text
            const submitBtn = addAccountForm.querySelector('button[type="submit"]');
            submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin mr-2"></i>Waiting for scan...';
            submitBtn.disabled = true;
            
            // Reload accounts
            await loadAccounts();
        } else {
            alert('Failed to create account: ' + (data.error || 'Unknown error'));
        }
    } catch (error) {
        console.error('Error creating account:', error);
        alert('Failed to create account. Please try again.');
    }
});

// Edit account
function editAccount(accountId) {
    const account = accounts.find(a => a.id === accountId);
    if (!account) return;
    
    editAccountId.value = account.id;
    editAccountName.value = account.name;
    editWebhookUrl.value = account.webhook_url;
    
    editAccountModal.classList.remove('hidden');
}

// Handle edit account form submission
editAccountForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const accountId = editAccountId.value;
    const formData = new FormData(editAccountForm);
    const accountData = {
        name: formData.get('name'),
        webhook_url: formData.get('webhook_url')
    };
    
    try {
        const response = await fetch(`/api/accounts/${accountId}`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(accountData)
        });
        
        const data = await response.json();
        
        if (data.success) {
            editAccountModal.classList.add('hidden');
            await loadAccounts();
        } else {
            alert('Failed to update account: ' + (data.error || 'Unknown error'));
        }
    } catch (error) {
        console.error('Error updating account:', error);
        alert('Failed to update account. Please try again.');
    }
});

closeEditModal.addEventListener('click', () => {
    editAccountModal.classList.add('hidden');
});

cancelEditBtn.addEventListener('click', () => {
    editAccountModal.classList.add('hidden');
});

// Delete account
function deleteAccount(accountId) {
    currentAccountId = accountId;
    deleteModal.classList.remove('hidden');
}

// Handle delete confirmation
confirmDeleteBtn.addEventListener('click', async () => {
    if (!currentAccountId) return;
    
    try {
        const response = await fetch(`/api/accounts/${currentAccountId}`, {
            method: 'DELETE'
        });
        
        const data = await response.json();
        
        if (data.success) {
            deleteModal.classList.add('hidden');
            await loadAccounts();
        } else {
            alert('Failed to delete account: ' + (data.error || 'Unknown error'));
        }
    } catch (error) {
        console.error('Error deleting account:', error);
        alert('Failed to delete account. Please try again.');
    }
});

cancelDeleteBtn.addEventListener('click', () => {
    deleteModal.classList.add('hidden');
});

// Socket.IO event handlers
socket.on('qr-update', (data) => {
    if (data.accountId === currentAccountId) {
        qrCodeImage.src = data.qrCode;
    }
});

socket.on('client-ready', (data) => {
    if (data.accountId === currentAccountId) {
        // Show success status
        connectionStatus.classList.remove('hidden');
        statusIcon.className = 'fas fa-check-circle text-green-600';
        statusText.textContent = 'WhatsApp account connected successfully!';
        statusText.className = 'text-green-600';
        
        // Reset form and close modal after delay
        setTimeout(() => {
            addAccountModal.classList.add('hidden');
            addAccountForm.reset();
            qrCodeSection.classList.add('hidden');
            connectionStatus.classList.add('hidden');
            
            const submitBtn = addAccountForm.querySelector('button[type="submit"]');
            submitBtn.innerHTML = '<i class="fas fa-plus mr-2"></i>Create Account';
            submitBtn.disabled = false;
            
            loadAccounts();
        }, 3000);
    }
    
    // Reload accounts to update status
    loadAccounts();
});

socket.on('auth-failure', (data) => {
    if (data.accountId === currentAccountId) {
        // Show error status
        connectionStatus.classList.remove('hidden');
        statusIcon.className = 'fas fa-exclamation-triangle text-red-600';
        statusText.textContent = 'Authentication failed. Please try again.';
        statusText.className = 'text-red-600';
        
        // Reset form
        const submitBtn = addAccountForm.querySelector('button[type="submit"]');
        submitBtn.innerHTML = '<i class="fas fa-plus mr-2"></i>Create Account';
        submitBtn.disabled = false;
    }
    
    // Reload accounts to update status
    loadAccounts();
});

socket.on('client-disconnected', (data) => {
    // Reload accounts to update status
    loadAccounts();
});

// Initialize app
document.addEventListener('DOMContentLoaded', () => {
    checkAuthStatus();
}); 