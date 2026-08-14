// popup.js
(function() {
  'use strict';

  // DOM Elements
  const toggleCheckbox = document.getElementById('toggleCheckbox');
  const statusBadge = document.getElementById('statusBadge');
  const toggleStatus = document.getElementById('toggleStatus');
  const blockerStatus = document.getElementById('blockerStatus');
  const statusText = document.getElementById('statusText');
  const reloadBtn = document.getElementById('reloadBtn');
  const shortsDot = document.getElementById('shortsDot');
  const shortsStatus = document.getElementById('shortsStatus');
  const playablesDot = document.getElementById('playablesDot');
  const playablesStatus = document.getElementById('playablesStatus');

  // Storage key
  const STORAGE_KEY = 'shortsBlockerEnabled';

  // Current state
  let currentState = true;

  // Update UI based on enabled state
  function updateUI(enabled) {
    currentState = enabled;

    // Update toggle
    toggleCheckbox.checked = enabled;

    // Update badge
    statusBadge.textContent = enabled ? 'Blocked' : 'Disabled';
    statusBadge.className = 'badge ' + (enabled ? 'badge-active' : 'badge-inactive');

    // Update toggle status text
    toggleStatus.textContent = enabled ? 'Active' : 'Inactive';

    // Update stats
    blockerStatus.textContent = enabled ? 'ON' : 'OFF';
    blockerStatus.className = 'stats-value ' + (enabled ? 'active' : 'inactive');

    statusText.textContent = enabled ? 'Active' : 'Inactive';
    statusText.className = 'stats-value ' + (enabled ? 'active' : 'inactive');

    // Update blocked items status
    const status = enabled ? 'Blocked' : 'Disabled';
    const dotClass = enabled ? 'active' : 'inactive';
    
    shortsDot.className = 'dot ' + dotClass;
    shortsStatus.textContent = status;
    
    playablesDot.className = 'dot ' + dotClass;
    playablesStatus.textContent = status;
  }

  // Load state from storage
  function loadState() {
    chrome.storage.local.get([STORAGE_KEY], function(result) {
      // Default to true if no setting exists
      const enabled = result[STORAGE_KEY] !== undefined ? result[STORAGE_KEY] : true;
      updateUI(enabled);
    });
  }

  // Save state to storage
  function saveState(enabled) {
    chrome.storage.local.set({ [STORAGE_KEY]: enabled }, function() {
      // Send message to active YouTube tab
      sendMessageToYouTubeTabs({
        action: 'toggleBlocker',
        enabled: enabled
      });
    });
  }

  // Send message to all YouTube tabs
  function sendMessageToYouTubeTabs(message) {
    chrome.tabs.query({ url: '*://*.youtube.com/*' }, function(tabs) {
      for (const tab of tabs) {
        chrome.tabs.sendMessage(tab.id, message).catch(() => {
          // Ignore errors (content script might not be ready)
        });
      }
    });
  }

  // Reload active YouTube tab
  function reloadYouTubeTab() {
    chrome.tabs.query({ active: true, currentWindow: true }, function(tabs) {
      if (tabs.length === 0) return;

      const activeTab = tabs[0];
      const url = activeTab.url || '';

      // Check if it's a YouTube tab
      if (url.includes('youtube.com')) {
        chrome.tabs.reload(activeTab.id, { bypassCache: true }, function() {
          // After reload, send message to ensure state is applied
          setTimeout(() => {
            sendMessageToYouTubeTabs({
              action: 'toggleBlocker',
              enabled: currentState
            });
          }, 500);
        });
      } else {
        // If not on YouTube, try to find any YouTube tab
        chrome.tabs.query({ url: '*://*.youtube.com/*' }, function(youtubeTabs) {
          if (youtubeTabs.length > 0) {
            chrome.tabs.update(youtubeTabs[0].id, { active: true }, function() {
              chrome.tabs.reload(youtubeTabs[0].id, { bypassCache: true });
            });
          } else {
            // Open YouTube in new tab
            chrome.tabs.create({ url: 'https://www.youtube.com/' });
          }
        });
      }
    });
  }

  // Toggle change handler
  function onToggleChange() {
    const enabled = toggleCheckbox.checked;
    updateUI(enabled);
    saveState(enabled);
  }

  // Reload button handler
  function onReloadClick() {
    reloadYouTubeTab();
  }

  // Listen for changes from other parts of the extension
  function setupStorageListener() {
    chrome.storage.onChanged.addListener((changes, namespace) => {
      if (namespace === 'local' && changes[STORAGE_KEY]) {
        const newValue = changes[STORAGE_KEY].newValue;
        if (newValue !== undefined && newValue !== currentState) {
          updateUI(newValue);
        }
      }
    });
  }

  // Listen for messages from content script
  function setupMessageListener() {
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (message.action === 'stateChanged') {
        if (message.enabled !== undefined && message.enabled !== currentState) {
          updateUI(message.enabled);
        }
        sendResponse({ success: true });
      }
      return true;
    });
  }

  // Initialize popup
  function init() {
    loadState();
    setupStorageListener();
    setupMessageListener();

    // Event listeners
    toggleCheckbox.addEventListener('change', onToggleChange);
    reloadBtn.addEventListener('click', onReloadClick);
  }

  // Start when DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();