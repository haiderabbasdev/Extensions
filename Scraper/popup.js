// popup.js

// State
let leads = [];
let isScraping = false;
let currentTabId = null;
let targetCount = 50;

// DOM Elements
const startBtn = document.getElementById('startBtn');
const stopBtn = document.getElementById('stopBtn');
const downloadBtn = document.getElementById('downloadBtn');
const downloadJsonBtn = document.getElementById('downloadJsonBtn');
const copyBtn = document.getElementById('copyBtn');
const statusBadge = document.getElementById('statusBadge');
const counterDisplay = document.getElementById('counterDisplay');
const targetDisplay = document.getElementById('targetDisplay');
const previewBody = document.getElementById('previewBody');
const previewCount = document.getElementById('previewCount');
const selectorBtns = document.querySelectorAll('.selector-btn');

console.log('LeadScraper loaded');

// Initialize
document.addEventListener('DOMContentLoaded', () => {
  console.log('DOM ready');
  
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    if (tabs[0]) {
      currentTabId = tabs[0].id;
      if (tabs[0].url && tabs[0].url.includes('google.com/maps')) {
        checkContentScript();
      } else {
        setStatus('error', 'Not on Maps');
      }
    }
  });

  setupMessageListener();
  setupButtonListeners();
  setupSelectorListeners();
});

function setupSelectorListeners() {
  selectorBtns.forEach(btn => {
    btn.addEventListener('click', function() {
      if (isScraping) return;
      selectorBtns.forEach(b => b.classList.remove('active'));
      this.classList.add('active');
      targetCount = parseInt(this.dataset.count);
      targetDisplay.textContent = `/ ${targetCount}`;
    });
  });
}

function checkContentScript() {
  if (!currentTabId) return;
  
  chrome.tabs.sendMessage(currentTabId, { action: 'ping' }, (response) => {
    if (chrome.runtime.lastError) {
      setStatus('error', 'Reload page');
      chrome.scripting.executeScript({
        target: { tabId: currentTabId },
        files: ['content.js']
      }).then(() => {
        setStatus('ready', 'Ready');
        setTimeout(() => checkContentScript(), 1000);
      }).catch(err => {
        console.error('Failed to inject:', err);
      });
    } else {
      setStatus('ready', 'Ready');
    }
  });
}

function setupMessageListener() {
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    console.log('Message received:', request);
    
    switch (request.action) {
      case 'countUpdate':
        console.log('Count update:', request.count);
        if (request.leads && request.leads.length > 0) {
          leads = request.leads;
        }
        updateCounter(request.count);
        updatePreview();
        sendResponse({ received: true });
        break;

      case 'scrapeComplete':
        console.log('Scrape complete! Leads:', request.leads.length);
        leads = request.leads || [];
        updateCounter(leads.length);
        updatePreview();
        
        isScraping = false;
        startBtn.disabled = false;
        stopBtn.disabled = true;
        selectorBtns.forEach(b => b.disabled = false);
        downloadBtn.disabled = false;
        downloadJsonBtn.disabled = false;
        copyBtn.disabled = false;
        
        setStatus('done', 'Done');
        
        sendResponse({ received: true });
        break;

      case 'scrapeError':
        setStatus('error', 'Error');
        isScraping = false;
        startBtn.disabled = false;
        stopBtn.disabled = true;
        selectorBtns.forEach(b => b.disabled = false);
        downloadBtn.disabled = true;
        downloadJsonBtn.disabled = true;
        copyBtn.disabled = true;
        sendResponse({ received: true });
        break;

      default:
        sendResponse({ received: true });
    }
    return true;
  });
}

function setupButtonListeners() {
  startBtn.addEventListener('click', startScraping);
  stopBtn.addEventListener('click', stopScraping);
  downloadBtn.addEventListener('click', downloadExcel);
  downloadJsonBtn.addEventListener('click', downloadJSON);
  copyBtn.addEventListener('click', copyToClipboard);
}

async function startScraping() {
  console.log('Start button clicked');
  
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tabs[0]) {
      console.log('No active tab');
      return;
    }

    currentTabId = tabs[0].id;
    console.log('Current tab ID:', currentTabId);
    
    if (!tabs[0].url || !tabs[0].url.includes('google.com/maps')) {
      setStatus('error', 'Not on Maps');
      setTimeout(() => setStatus('ready', 'Ready'), 3000);
      return;
    }

    leads = [];
    isScraping = true;
    
    setStatus('scraping', 'Scraping...');
    startBtn.disabled = true;
    stopBtn.disabled = false;
    selectorBtns.forEach(b => b.disabled = true);
    updateCounter(0);
    updatePreview();
    downloadBtn.disabled = true;
    downloadJsonBtn.disabled = true;
    copyBtn.disabled = true;

    console.log('Sending startScrape to content script');

    chrome.tabs.sendMessage(currentTabId, { 
      action: 'startScrape',
      targetCount: targetCount 
    }, (response) => {
      if (chrome.runtime.lastError) {
        console.error('Error:', chrome.runtime.lastError);
        setStatus('error', 'Error');
        isScraping = false;
        startBtn.disabled = false;
        stopBtn.disabled = true;
        return;
      }

      if (response && response.success) {
        console.log('Scrape started successfully');
      } else if (response && response.error) {
        console.error('Scrape error:', response.error);
        setStatus('error', 'Error');
        isScraping = false;
        startBtn.disabled = false;
        stopBtn.disabled = true;
      }
    });

  } catch (error) {
    console.error('Exception:', error);
    setStatus('error', 'Error');
    isScraping = false;
    startBtn.disabled = false;
    stopBtn.disabled = true;
  }
}

function stopScraping() {
  console.log('Stop button clicked');
  
  if (currentTabId) {
    chrome.tabs.sendMessage(currentTabId, { action: 'stopScrape' });
  }
  
  isScraping = false;
  setStatus('ready', 'Stopped');
  startBtn.disabled = false;
  stopBtn.disabled = true;
  selectorBtns.forEach(b => b.disabled = false);
  downloadBtn.disabled = true;
  downloadJsonBtn.disabled = true;
  copyBtn.disabled = true;
}

function downloadExcel() {
  if (leads.length === 0) return;

  try {
    if (typeof XLSX === 'undefined') {
      alert('Excel library not loaded.');
      return;
    }

    const excelData = leads.map((lead, index) => ({
      '#': index + 1,
      'Business Name': lead.businessName || '',
      'Phone': lead.phone || '',
      'Website': lead.website || '',
      'Has Website': lead.website ? 'Yes' : 'No'
    }));

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(excelData);
    ws['!cols'] = [
      { wch: 5 }, { wch: 40 }, { wch: 20 }, { wch: 40 }, { wch: 12 }
    ];
    XLSX.utils.book_append_sheet(wb, ws, 'Leads');

    const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([wbout], { 
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' 
    });
    
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `leads_${new Date().toISOString().slice(0, 10)}.xlsx`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    
  } catch (error) {
    alert('Error creating Excel file.');
  }
}

function downloadJSON() {
  if (leads.length === 0) return;
  
  const jsonData = leads.map((lead, index) => ({
    '#' : index + 1,
    'Business Name': lead.businessName || '',
    'Phone': lead.phone || '',
    'Website': lead.website || ''
  }));
  
  const jsonStr = JSON.stringify(jsonData, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `leads_${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function copyToClipboard() {
  if (leads.length === 0) return;
  
  let text = 'Business Name\tPhone\tWebsite\n';
  leads.forEach(lead => {
    text += `${lead.businessName || ''}\t${lead.phone || ''}\t${lead.website || ''}\n`;
  });
  
  navigator.clipboard.writeText(text).then(() => {
    copyBtn.textContent = 'Copied';
    setTimeout(() => copyBtn.textContent = 'Copy', 2000);
  }).catch(() => {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    document.body.removeChild(textarea);
    copyBtn.textContent = 'Copied';
    setTimeout(() => copyBtn.textContent = 'Copy', 2000);
  });
}

function updateCounter(count) {
  counterDisplay.textContent = count;
}

function updatePreview() {
  if (leads.length === 0) {
    previewBody.innerHTML = `
      <tr class="empty-row">
        <td colspan="3">No data captured yet</td>
      </tr>
    `;
    previewCount.textContent = '0 leads';
    return;
  }

  const recentLeads = leads.slice(-5);
  previewCount.textContent = `${leads.length} leads`;
  
  let html = '';
  recentLeads.forEach(lead => {
    const nameDisplay = lead.businessName || 'Unnamed';
    const phoneDisplay = lead.phone || '—';
    const hasWebsite = lead.website && 
                      lead.website !== 'null' && 
                      lead.website.trim() !== '' &&
                      !lead.website.includes('google.com');
    
    const websiteDisplay = hasWebsite ? 
      '<span class="website-yes">Yes</span>' : 
      '<span class="website-no">No</span>';
    
    html += `
      <tr>
        <td title="${nameDisplay}">${nameDisplay.substring(0, 28)}${nameDisplay.length > 28 ? '...' : ''}</td>
        <td>${phoneDisplay}</td>
        <td>${websiteDisplay}</td>
      </tr>
    `;
  });

  previewBody.innerHTML = html;
}

function setStatus(type, text) {
  console.log(`Status set to: ${type} - ${text}`);
  statusBadge.className = `status-badge ${type}`;
  statusBadge.textContent = text;
}

// Handle tab updates
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (tabId === currentTabId && changeInfo.url && !changeInfo.url.includes('google.com/maps')) {
    if (isScraping) {
      isScraping = false;
      setStatus('ready', 'Ready');
      startBtn.disabled = false;
      stopBtn.disabled = true;
      downloadBtn.disabled = true;
      downloadJsonBtn.disabled = true;
      copyBtn.disabled = true;
    }
  }
});

// Handle tab removal
chrome.tabs.onRemoved.addListener((tabId) => {
  if (tabId === currentTabId && isScraping) {
    isScraping = false;
    setStatus('ready', 'Ready');
    startBtn.disabled = false;
    stopBtn.disabled = true;
    downloadBtn.disabled = true;
    downloadJsonBtn.disabled = true;
    copyBtn.disabled = true;
  }
});