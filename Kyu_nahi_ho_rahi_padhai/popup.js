// popup.js - User interface ka logic

// Load settings when popup opens
document.addEventListener('DOMContentLoaded', () => {
    loadSettings();
    setupEventListeners();
});

function loadSettings() {
    chrome.storage.sync.get(['enabled', 'excludedChannels'], (data) => {
        // Set toggle switch
        const toggle = document.getElementById('enableToggle');
        toggle.checked = data.enabled !== false; // Default true
        
        // Display channel list
        const channels = data.excludedChannels || [];
        displayChannels(channels);
    });
}

function displayChannels(channels) {
    const container = document.getElementById('channelList');
    container.innerHTML = '';
    
    if (channels.length === 0) {
        container.innerHTML = '<div style="color: #999; text-align: center;">No channels added yet</div>';
        return;
    }
    
    channels.forEach(channel => {
        const div = document.createElement('div');
        div.className = 'channel-item';
        div.innerHTML = `
            <span>📺 ${channel}</span>
            <button class="remove-btn" data-channel="${channel}">Remove</button>
        `;
        container.appendChild(div);
    });
    
    // Add remove button event listeners
    document.querySelectorAll('.remove-btn').forEach(btn => {
        btn.addEventListener('click', () => removeChannel(btn.dataset.channel));
    });
}

function addChannel() {
    const input = document.getElementById('channelInput');
    let channelName = input.value.trim();
    
    if (!channelName) {
        showStatus('❌ Please enter a channel name', 'error');
        return;
    }
    
    chrome.storage.sync.get(['excludedChannels'], (data) => {
        let channels = data.excludedChannels || [];
        
        if (channels.includes(channelName)) {
            showStatus('❌ Channel already in list', 'error');
            return;
        }
        
        channels.push(channelName);
        chrome.storage.sync.set({ excludedChannels: channels }, () => {
            displayChannels(channels);
            input.value = '';
            showStatus(`✅ Added "${channelName}" to exclusion list`);
        });
    });
}

function removeChannel(channelName) {
    chrome.storage.sync.get(['excludedChannels'], (data) => {
        let channels = data.excludedChannels || [];
        channels = channels.filter(ch => ch !== channelName);
        chrome.storage.sync.set({ excludedChannels: channels }, () => {
            displayChannels(channels);
            showStatus(`✅ Removed "${channelName}" from exclusion list`);
        });
    });
}

function setupEventListeners() {
    document.getElementById('addChannel').addEventListener('click', addChannel);
    document.getElementById('channelInput').addEventListener('keypress', (e) => {
        if (e.key === 'Enter') addChannel();
    });
    
    document.getElementById('enableToggle').addEventListener('change', (e) => {
        chrome.storage.sync.set({ enabled: e.target.checked }, () => {
            showStatus(e.target.checked ? '✅ Extension enabled' : '⏸️ Extension disabled');
        });
    });
}

function showStatus(message, type = 'success') {
    const statusDiv = document.getElementById('status');
    statusDiv.textContent = message;
    statusDiv.style.background = type === 'error' ? '#ffebee' : '#e8f5e9';
    statusDiv.style.color = type === 'error' ? '#c62828' : '#2e7d32';
    
    setTimeout(() => {
        statusDiv.style.background = '#e8f5e9';
        statusDiv.style.color = '#2e7d32';
        statusDiv.textContent = 'Settings saved!';
    }, 2000);
}