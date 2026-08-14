// content.js - YouTube page pe chalta hai

console.log("🔴🔴🔴 CONTENT SCRIPT STARTED! 🔴🔴🔴");

// Global variables
let settings = {
    enabled: true,
    excludedChannels: [],
    customImage: "https://i.pinimg.com/736x/0e/21/15/0e2115097e515bf34b1fcbcb47b94661.jpg"
};

let processedThumbnails = new Set(); // Already processed thumbnails track karne ke liye

// Function to get channel name from video element
function getChannelName(videoElement) {
    // Method 1: Check for channel name in the video element
    const channelLink = videoElement.querySelector('yt-formatted-string#text a, a.yt-simple-endpoint[href^="/@"]');
    if (channelLink) {
        return channelLink.textContent.trim();
    }
    
    // Method 2: Check for channel name in nearby elements
    const parent = videoElement.closest('ytd-rich-item-renderer, ytd-video-renderer, ytd-compact-video-renderer');
    if (parent) {
        const channelNameEl = parent.querySelector('yt-formatted-string#text a, #channel-name a, yt-channel-name a');
        if (channelNameEl) {
            return channelNameEl.textContent.trim();
        }
    }
    
    return null;
}

// Function to check if a video should be excluded
function shouldExcludeThumbnail(videoElement) {
    if (!settings.enabled) return true; // Extension disabled → don't replace
    
    const channelName = getChannelName(videoElement);
    if (!channelName) return false; // Channel name nahi mila → replace karo
    
    // Check if channel is in excluded list (case-insensitive comparison)
    const isExcluded = settings.excludedChannels.some(excluded => 
        excluded.toLowerCase() === channelName.toLowerCase()
    );
    
    if (isExcluded) {
        console.log(`⏸️ Excluded: ${channelName} - Keeping original thumbnail`);
    }
    
    return isExcluded;
}

// Main function to replace thumbnails
function replaceThumbnails() {
    if (!settings.enabled) {
        console.log("⏸️ Extension disabled, skipping replacement");
        return;
    }
    
    console.log("🔍 Looking for thumbnails...");
    let replacedCount = 0;
    let excludedCount = 0;
    
    // Find all video containers
    const videoContainers = document.querySelectorAll(
        'ytd-rich-item-renderer, ytd-video-renderer, ytd-compact-video-renderer, ytd-grid-video-renderer'
    );
    
    videoContainers.forEach(container => {
        const thumbnailImg = container.querySelector('img.yt-core-image, img[src*="i.ytimg.com/vi/"], #thumbnail img');
        
        if (!thumbnailImg) return;
        
        // Create unique ID for this thumbnail
        const thumbnailId = thumbnailImg.src || thumbnailImg.getAttribute('data-org-src');
        if (processedThumbnails.has(thumbnailId)) return;
        
        // Check if this video should be excluded
        const shouldExclude = shouldExcludeThumbnail(container);
        
        if (shouldExclude) {
            excludedCount++;
            processedThumbnails.add(thumbnailId);
            return;
        }
        
        // Replace thumbnail
        if (!thumbnailImg.hasAttribute('data-replaced')) {
            thumbnailImg.setAttribute('data-org-src', thumbnailImg.src);
            thumbnailImg.setAttribute('data-replaced', 'true');
            thumbnailImg.src = settings.customImage;
            thumbnailImg.srcset = '';
            thumbnailImg.style.objectFit = 'cover';
            replacedCount++;
            processedThumbnails.add(thumbnailId);
        }
    });
    
    if (replacedCount > 0 || excludedCount > 0) {
        console.log(`📊 Replaced: ${replacedCount} | Excluded: ${excludedCount}`);
    }
}

// Load settings from storage
function loadSettings() {
    chrome.storage.sync.get(['enabled', 'excludedChannels', 'customImage'], (data) => {
        settings.enabled = data.enabled !== false;
        settings.excludedChannels = data.excludedChannels || [];
        settings.customImage = data.customImage || "https://i.pinimg.com/736x/0e/21/15/0e2115097e515bf34b1fcbcb47b94661.jpg";
        
        console.log("✅ Settings loaded:", settings);
        console.log(`🚫 Excluded channels: ${settings.excludedChannels.join(', ') || 'None'}`);
        
        // Clear processed set and re-run when settings change
        processedThumbnails.clear();
        replaceThumbnails();
    });
}

// Listen for settings changes
chrome.storage.onChanged.addListener((changes, namespace) => {
    if (changes.enabled) {
        settings.enabled = changes.enabled.newValue;
        console.log(`Extension ${settings.enabled ? 'enabled' : 'disabled'}`);
        if (settings.enabled) {
            processedThumbnails.clear();
            replaceThumbnails();
        }
    }
    
    if (changes.excludedChannels) {
        settings.excludedChannels = changes.excludedChannels.newValue || [];
        console.log("Excluded channels updated:", settings.excludedChannels);
        processedThumbnails.clear();
        replaceThumbnails();
    }
    
    if (changes.customImage) {
        settings.customImage = changes.customImage.newValue;
        console.log("Custom image updated");
        processedThumbnails.clear();
        replaceThumbnails();
    }
});

// Initialize
loadSettings();

// Watch for dynamically loaded content
const observer = new MutationObserver(() => {
    if (settings.enabled) {
        replaceThumbnails();
    }
});

observer.observe(document.body, {
    childList: true,
    subtree: true
});

// Also run when page becomes visible
document.addEventListener('visibilitychange', () => {
    if (!document.hidden && settings.enabled) {
        replaceThumbnails();
    }
});

console.log("🚀 YouTube Thumbnail Swapper Active!");