// background.js - Extension ke background mein chalta hai

// Jab extension install ho, default settings set karo
chrome.runtime.onInstalled.addListener(() => {
    chrome.storage.sync.set({
        enabled: true,  // Extension on/off
        excludedChannels: ["Kurzgesagt", "MrBeast"], // Default excluded channels
        customImage: "https://picsum.photos/id/100/320/180" // Default image
    });
    console.log("Extension installed! Default settings saved.");
});