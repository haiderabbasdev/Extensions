// content.js
(function() {
  'use strict';

  // Configuration
  const CONFIG = {
    SHORTS_SELECTORS: [
      'a[href*="/shorts/"]',
      'ytd-rich-item-renderer a[href*="/shorts/"]',
      'ytd-video-renderer a[href*="/shorts/"]',
      'ytd-grid-video-renderer a[href*="/shorts/"]',
      'ytd-compact-video-renderer a[href*="/shorts/"]',
      'ytd-reel-shelf-renderer',
      'ytd-shorts-lockup-view-model',
      'ytd-reel-shelf-renderer[is-shorts]',
      '#contents ytd-rich-item-renderer a[href*="/shorts/"]',
      '#dismissible a[href*="/shorts/"]'
    ],
    SHORTS_CONTAINER_SELECTORS: [
      'ytd-reel-shelf-renderer',
      'ytd-shorts-lockup-view-model',
      'ytd-reel-shelf-renderer[is-shorts]'
    ],
    SHORTS_SHELF_SELECTORS: [
      'ytd-reel-shelf-renderer',
      'ytd-shorts-lockup-view-model',
      'ytd-reel-shelf-renderer[is-shorts]',
      '#dismissible ytd-reel-shelf-renderer',
      'ytd-rich-section-renderer ytd-reel-shelf-renderer'
    ],
    // New: Playables game selectors
    PLAYABLES_SELECTORS: [
      'a[href*="/playables"]',
      'ytd-rich-item-renderer a[href*="/playables"]',
      'ytd-video-renderer a[href*="/playables"]',
      'ytd-grid-video-renderer a[href*="/playables"]',
      'ytd-compact-video-renderer a[href*="/playables"]',
      'ytd-playables-shelf-renderer',
      'ytd-playables-carousel-renderer',
      '#dismissible a[href*="/playables"]'
    ],
    PLAYABLES_CONTAINER_SELECTORS: [
      'ytd-playables-shelf-renderer',
      'ytd-playables-carousel-renderer',
      'ytd-rich-section-renderer ytd-playables-shelf-renderer'
    ],
    PLAYABLES_SHELF_SELECTORS: [
      'ytd-playables-shelf-renderer',
      'ytd-playables-carousel-renderer'
    ]
  };

  // State
  let isShortsPage = false;
  let isPlayablesPage = false;
  let observer = null;
  let hasNavigatedAway = false;
  let isEnabled = true;
  let blockTimeout = null;
  let scanScheduled = false;
  let lastUrl = window.location.href;

  // Storage key
  const STORAGE_KEY = 'shortsBlockerEnabled';

  // Helper: Check if current URL is a Shorts page
  function isCurrentPageShorts() {
    return window.location.pathname.includes('/shorts/');
  }

  // Helper: Check if current URL is a Playables page
  function isCurrentPagePlayables() {
    return window.location.pathname.includes('/playables');
  }

  // Helper: Check if URL is a Shorts URL
  function isShortsUrl(url) {
    if (!url) return false;
    try {
      const urlObj = new URL(url, window.location.origin);
      return urlObj.pathname.includes('/shorts/');
    } catch {
      return url.includes('/shorts/');
    }
  }

  // Helper: Check if URL is a Playables URL
  function isPlayablesUrl(url) {
    if (!url) return false;
    try {
      const urlObj = new URL(url, window.location.origin);
      return urlObj.pathname.includes('/playables');
    } catch {
      return url.includes('/playables');
    }
  }

  // Helper: Check if element or its children contain Shorts link
  function containsShortsLink(element) {
    if (!element) return false;
    
    // Check if element itself is a Shorts link
    if (element.tagName === 'A' && isShortsUrl(element.getAttribute('href'))) {
      return true;
    }

    // Check for Shorts links in children
    const links = element.querySelectorAll('a[href*="/shorts/"]');
    if (links.length > 0) {
      for (const link of links) {
        if (isShortsUrl(link.getAttribute('href'))) {
          return true;
        }
      }
    }

    // Check if element is a Shorts container
    if (CONFIG.SHORTS_CONTAINER_SELECTORS.some(selector => 
      element.matches && element.matches(selector)
    )) {
      return true;
    }

    return false;
  }

  // Helper: Check if element or its children contain Playables link
  function containsPlayablesLink(element) {
    if (!element) return false;
    
    // Check if element itself is a Playables link
    if (element.tagName === 'A' && isPlayablesUrl(element.getAttribute('href'))) {
      return true;
    }

    // Check for Playables links in children
    const links = element.querySelectorAll('a[href*="/playables"]');
    if (links.length > 0) {
      for (const link of links) {
        if (isPlayablesUrl(link.getAttribute('href'))) {
          return true;
        }
      }
    }

    // Check if element is a Playables container
    if (CONFIG.PLAYABLES_CONTAINER_SELECTORS.some(selector => 
      element.matches && element.matches(selector)
    )) {
      return true;
    }

    return false;
  }

  // Helper: Get the containing shelf for a shorts element
  function getContainingShelf(element) {
    for (const selector of CONFIG.SHORTS_SHELF_SELECTORS) {
      const shelf = element.closest(selector);
      if (shelf) return shelf;
    }
    return null;
  }

  // Helper: Get the containing shelf for a playables element
  function getContainingPlayablesShelf(element) {
    for (const selector of CONFIG.PLAYABLES_SHELF_SELECTORS) {
      const shelf = element.closest(selector);
      if (shelf) return shelf;
    }
    return null;
  }

  // Helper: Check if element is a Shorts shelf
  function isShortsShelf(element) {
    if (!element) return false;
    return CONFIG.SHORTS_SHELF_SELECTORS.some(selector => 
      element.matches && element.matches(selector)
    );
  }

  // Helper: Check if shelf contains only Shorts content
  function isPureShortsShelf(shelf) {
    if (!shelf) return false;
    
    // Check if shelf has any normal video links
    const normalVideos = shelf.querySelectorAll('a[href*="/watch"]:not([href*="/shorts/"])');
    const hasNormalVideos = Array.from(normalVideos).some(link => {
      const href = link.getAttribute('href');
      return href && !href.includes('/shorts/');
    });

    // Check if shelf has any shorts links
    const shortsLinks = shelf.querySelectorAll('a[href*="/shorts/"]');
    const hasShorts = shortsLinks.length > 0;

    // If it has shorts and no normal videos, it's a pure shorts shelf
    return hasShorts && !hasNormalVideos;
  }

  // Helper: Check if shelf contains only Playables content
  function isPurePlayablesShelf(shelf) {
    if (!shelf) return false;
    
    // Check if shelf has any normal video links
    const normalVideos = shelf.querySelectorAll('a[href*="/watch"]:not([href*="/shorts/"]):not([href*="/playables"])');
    const hasNormalVideos = Array.from(normalVideos).some(link => {
      const href = link.getAttribute('href');
      return href && !href.includes('/shorts/') && !href.includes('/playables');
    });

    // Check if shelf has any playables links
    const playablesLinks = shelf.querySelectorAll('a[href*="/playables"]');
    const hasPlayables = playablesLinks.length > 0;

    // If it has playables and no normal videos, it's a pure playables shelf
    return hasPlayables && !hasNormalVideos;
  }

  // Load enabled state from storage
  function loadEnabledState() {
    chrome.storage.local.get([STORAGE_KEY], function(result) {
      // Default to true if no setting exists
      isEnabled = result[STORAGE_KEY] !== undefined ? result[STORAGE_KEY] : true;
      
      // If disabled, clean up any blocking
      if (!isEnabled) {
        restoreBlockedElements();
      } else {
        // If enabled, run blocking
        if (isCurrentPageShorts() || isCurrentPagePlayables()) {
          handleBlockedPageNavigation();
        } else {
          blockBlockedContent();
        }
      }
    });
  }

  // Restore previously blocked elements (for when extension is disabled)
  function restoreBlockedElements() {
    document.querySelectorAll('[data-blocked="true"]').forEach(el => {
      el.style.display = '';
      el.dataset.blocked = 'false';
      // Remove placeholder if exists
      const placeholder = el.previousSibling;
      if (placeholder && placeholder.dataset && placeholder.dataset.blocked === 'true') {
        placeholder.remove();
      }
    });
  }

  // Block Playables elements
  function blockPlayablesElements() {
    if (!isEnabled) return;
    if (isCurrentPagePlayables()) return;

    const elementsToRemove = new Set();
    const shelvesToRemove = new Set();

    // Find and remove all Playables elements
    CONFIG.PLAYABLES_SELECTORS.forEach(selector => {
      try {
        document.querySelectorAll(selector).forEach(el => {
          // Check if element or its parent is already marked for removal
          let current = el;
          while (current && current !== document.body) {
            if (current.dataset && current.dataset.blocked === 'true') {
              return;
            }
            current = current.parentElement;
          }

          // Check for playables shelf first
          const shelf = getContainingPlayablesShelf(el);
          if (shelf && isPurePlayablesShelf(shelf)) {
            if (!shelf.dataset.blocked) {
              shelvesToRemove.add(shelf);
              shelf.dataset.blocked = 'true';
            }
            return;
          }

          // Find the actual container to remove
          let container = el.closest('ytd-rich-item-renderer') ||
                         el.closest('ytd-video-renderer') ||
                         el.closest('ytd-grid-video-renderer') ||
                         el.closest('ytd-compact-video-renderer') ||
                         el.closest('ytd-playables-shelf-renderer') ||
                         el.closest('ytd-playables-carousel-renderer') ||
                         el.closest('#dismissible') ||
                         el.closest('ytd-item-section-renderer') ||
                         el;

          // Don't remove entire sections if they contain mix of playables and normal videos
          if (container.closest && container.closest('ytd-item-section-renderer')) {
            const section = container.closest('ytd-item-section-renderer');
            // Check if section has any non-playables videos
            const normalVideos = section.querySelectorAll('ytd-video-renderer:not([data-blocked]), ytd-grid-video-renderer:not([data-blocked])');
            const hasNormalVideos = Array.from(normalVideos).some(video => {
              const link = video.querySelector('a[href*="/watch"]');
              if (!link) return false;
              const href = link.getAttribute('href');
              return href && !href.includes('/playables') && !href.includes('/shorts/');
            });

            if (hasNormalVideos) {
              // Only remove the specific Playables item, not the whole section
              const itemToRemove = container.closest('ytd-rich-item-renderer') ||
                                  container.closest('ytd-video-renderer') ||
                                  container.closest('ytd-grid-video-renderer');
              if (itemToRemove && !itemToRemove.dataset.blocked) {
                elementsToRemove.add(itemToRemove);
                itemToRemove.dataset.blocked = 'true';
              }
              return;
            }
          }

          // For standalone Playables containers or pure Playables sections
          if (CONFIG.PLAYABLES_CONTAINER_SELECTORS.some(selector => 
            container.matches && container.matches(selector)
          )) {
            const hasNormalContent = container.querySelector('ytd-video-renderer a[href*="/watch"]:not([href*="/playables"]):not([href*="/shorts/"])');
            if (!hasNormalContent && !container.dataset.blocked) {
              elementsToRemove.add(container);
              container.dataset.blocked = 'true';
              return;
            }
          }

          // For individual Playables items
          if (isPlayablesUrl(container.getAttribute('href')) || 
              (container.querySelector && container.querySelector('a[href*="/playables"]'))) {
            const item = container.closest('ytd-rich-item-renderer') ||
                        container.closest('ytd-video-renderer') ||
                        container.closest('ytd-grid-video-renderer') ||
                        container.closest('ytd-compact-video-renderer') ||
                        container;
            
            if (item && !item.dataset.blocked) {
              elementsToRemove.add(item);
              item.dataset.blocked = 'true';
            }
          }
        });
      } catch (e) {
        // Silently continue if selector fails
      }
    });

    // Remove shelves
    shelvesToRemove.forEach(el => {
      if (el && el.parentNode) {
        const placeholder = document.createElement('div');
        placeholder.style.display = 'none';
        placeholder.dataset.blocked = 'true';
        el.parentNode.insertBefore(placeholder, el);
        el.remove();
      }
    });

    // Remove individual elements
    elementsToRemove.forEach(el => {
      if (el && el.parentNode) {
        // Check if parent is a shelf that's already being removed
        const parentShelf = getContainingPlayablesShelf(el);
        if (parentShelf && shelvesToRemove.has(parentShelf)) {
          return;
        }

        const placeholder = document.createElement('div');
        placeholder.style.display = 'none';
        placeholder.dataset.blocked = 'true';
        el.parentNode.insertBefore(placeholder, el);
        el.remove();
      }
    });

    // Hide any remaining Playables containers
    CONFIG.PLAYABLES_CONTAINER_SELECTORS.forEach(selector => {
      try {
        document.querySelectorAll(selector).forEach(el => {
          if (!el.dataset.blocked) {
            const hasNormalContent = el.querySelector('ytd-video-renderer a[href*="/watch"]:not([href*="/playables"]):not([href*="/shorts/"])');
            if (!hasNormalContent) {
              el.style.display = 'none';
              el.dataset.blocked = 'true';
            }
          }
        });
      } catch (e) {
        // Silently continue
      }
    });
  }

  // Block Shorts elements
  function blockShortsElements() {
    if (!isEnabled) return;
    if (isCurrentPageShorts()) return;

    const elementsToRemove = new Set();
    const shelvesToRemove = new Set();

    // Find and remove all Shorts elements
    CONFIG.SHORTS_SELECTORS.forEach(selector => {
      try {
        document.querySelectorAll(selector).forEach(el => {
          // Check if element or its parent is already marked for removal
          let current = el;
          while (current && current !== document.body) {
            if (current.dataset && current.dataset.blocked === 'true') {
              return;
            }
            current = current.parentElement;
          }

          // Check for shorts shelf first
          const shelf = getContainingShelf(el);
          if (shelf && isPureShortsShelf(shelf)) {
            if (!shelf.dataset.blocked) {
              shelvesToRemove.add(shelf);
              shelf.dataset.blocked = 'true';
            }
            return;
          }

          // Find the actual container to remove
          let container = el.closest('ytd-rich-item-renderer') ||
                         el.closest('ytd-video-renderer') ||
                         el.closest('ytd-grid-video-renderer') ||
                         el.closest('ytd-compact-video-renderer') ||
                         el.closest('ytd-reel-shelf-renderer') ||
                         el.closest('ytd-shorts-lockup-view-model') ||
                         el.closest('#dismissible') ||
                         el.closest('ytd-item-section-renderer') ||
                         el;

          // Don't remove entire sections if they contain mix of shorts and normal videos
          if (container.closest && container.closest('ytd-item-section-renderer')) {
            const section = container.closest('ytd-item-section-renderer');
            // Check if section has any non-shorts videos
            const normalVideos = section.querySelectorAll('ytd-video-renderer:not([data-blocked]), ytd-grid-video-renderer:not([data-blocked])');
            const hasNormalVideos = Array.from(normalVideos).some(video => {
              const link = video.querySelector('a[href*="/watch"]');
              if (!link) return false;
              const href = link.getAttribute('href');
              return href && !href.includes('/shorts/') && !href.includes('/playables');
            });

            if (hasNormalVideos) {
              // Only remove the specific Shorts item, not the whole section
              const itemToRemove = container.closest('ytd-rich-item-renderer') ||
                                  container.closest('ytd-video-renderer') ||
                                  container.closest('ytd-grid-video-renderer');
              if (itemToRemove && !itemToRemove.dataset.blocked) {
                elementsToRemove.add(itemToRemove);
                itemToRemove.dataset.blocked = 'true';
              }
              return;
            }
          }

          // For standalone Shorts containers or pure Shorts sections
          if (CONFIG.SHORTS_CONTAINER_SELECTORS.some(selector => 
            container.matches && container.matches(selector)
          )) {
            const hasNormalContent = container.querySelector('ytd-video-renderer a[href*="/watch"]:not([href*="/shorts/"]):not([href*="/playables"])');
            if (!hasNormalContent && !container.dataset.blocked) {
              elementsToRemove.add(container);
              container.dataset.blocked = 'true';
              return;
            }
          }

          // For individual Shorts items
          if (isShortsUrl(container.getAttribute('href')) || 
              (container.querySelector && container.querySelector('a[href*="/shorts/"]'))) {
            const item = container.closest('ytd-rich-item-renderer') ||
                        container.closest('ytd-video-renderer') ||
                        container.closest('ytd-grid-video-renderer') ||
                        container.closest('ytd-compact-video-renderer') ||
                        container;
            
            if (item && !item.dataset.blocked) {
              elementsToRemove.add(item);
              item.dataset.blocked = 'true';
            }
          }
        });
      } catch (e) {
        // Silently continue if selector fails
      }
    });

    // Remove shelves
    shelvesToRemove.forEach(el => {
      if (el && el.parentNode) {
        const placeholder = document.createElement('div');
        placeholder.style.display = 'none';
        placeholder.dataset.blocked = 'true';
        el.parentNode.insertBefore(placeholder, el);
        el.remove();
      }
    });

    // Remove individual elements
    elementsToRemove.forEach(el => {
      if (el && el.parentNode) {
        // Check if parent is a shelf that's already being removed
        const parentShelf = getContainingShelf(el);
        if (parentShelf && shelvesToRemove.has(parentShelf)) {
          return;
        }

        const placeholder = document.createElement('div');
        placeholder.style.display = 'none';
        placeholder.dataset.blocked = 'true';
        el.parentNode.insertBefore(placeholder, el);
        el.remove();
      }
    });

    // Hide any remaining Shorts containers
    CONFIG.SHORTS_CONTAINER_SELECTORS.forEach(selector => {
      try {
        document.querySelectorAll(selector).forEach(el => {
          if (!el.dataset.blocked) {
            const hasNormalContent = el.querySelector('ytd-video-renderer a[href*="/watch"]:not([href*="/shorts/"]):not([href*="/playables"])');
            if (!hasNormalContent) {
              el.style.display = 'none';
              el.dataset.blocked = 'true';
            }
          }
        });
      } catch (e) {
        // Silently continue
      }
    });
  }

  // Handle navigation to blocked pages (Shorts or Playables)
  function handleBlockedPageNavigation() {
    if (!isEnabled) return;
    if (!isCurrentPageShorts() && !isCurrentPagePlayables()) return;
    if (hasNavigatedAway) return;

    if (isCurrentPageShorts()) {
      isShortsPage = true;
    }
    if (isCurrentPagePlayables()) {
      isPlayablesPage = true;
    }
    
    hasNavigatedAway = true;
    
    // Redirect to YouTube home
    window.location.href = 'https://www.youtube.com/';
  }

  // Block all blocked content (Shorts + Playables)
  function blockBlockedContent() {
    if (!isEnabled) return;
    if (isCurrentPageShorts() || isCurrentPagePlayables()) {
      handleBlockedPageNavigation();
      return;
    }

    // Debounce repeated scans
    if (blockTimeout) {
      clearTimeout(blockTimeout);
    }

    blockTimeout = setTimeout(() => {
      blockShortsElements();
      blockPlayablesElements();
      blockTimeout = null;
    }, 100);
  }

  // Handle dynamic content changes
  function setupMutationObserver() {
    if (observer) {
      observer.disconnect();
    }

    let mutationCount = 0;

    observer = new MutationObserver((mutations) => {
      let shouldCheck = false;

      for (const mutation of mutations) {
        // Check for new nodes
        if (mutation.addedNodes.length > 0) {
          for (const node of mutation.addedNodes) {
            if (node.nodeType === Node.ELEMENT_NODE) {
              // Check if new content contains Shorts or Playables
              if (containsShortsLink(node) || containsPlayablesLink(node)) {
                shouldCheck = true;
                break;
              }
              // Check if URL changed
              if (node.tagName === 'YT-APP' || node.id === 'content') {
                shouldCheck = true;
                break;
              }
            }
          }
        }
        // Check for attribute changes that might indicate navigation
        if (mutation.type === 'attributes' && mutation.attributeName === 'href') {
          const target = mutation.target;
          if (target.tagName === 'A') {
            const href = target.getAttribute('href');
            
            // Handle Shorts links
            if (href && isShortsUrl(href)) {
              // Block this specific link
              if (isEnabled) {
                const container = target.closest('ytd-rich-item-renderer') ||
                                target.closest('ytd-video-renderer') ||
                                target.closest('ytd-grid-video-renderer') ||
                                target.closest('ytd-compact-video-renderer') ||
                                target;
                
                // Check if this is part of a shorts shelf
                const shelf = getContainingShelf(container);
                if (shelf && isPureShortsShelf(shelf)) {
                  if (!shelf.dataset.blocked) {
                    shelf.dataset.blocked = 'true';
                    const placeholder = document.createElement('div');
                    placeholder.style.display = 'none';
                    placeholder.dataset.blocked = 'true';
                    shelf.parentNode.insertBefore(placeholder, shelf);
                    shelf.remove();
                  }
                  return;
                }

                if (container && !container.dataset.blocked) {
                  container.dataset.blocked = 'true';
                  if (container.parentNode) {
                    const placeholder = document.createElement('div');
                    placeholder.style.display = 'none';
                    placeholder.dataset.blocked = 'true';
                    container.parentNode.insertBefore(placeholder, container);
                    container.remove();
                  }
                }
              }
            }
            
            // Handle Playables links
            if (href && isPlayablesUrl(href)) {
              // Block this specific link
              if (isEnabled) {
                const container = target.closest('ytd-rich-item-renderer') ||
                                target.closest('ytd-video-renderer') ||
                                target.closest('ytd-grid-video-renderer') ||
                                target.closest('ytd-compact-video-renderer') ||
                                target;
                
                // Check if this is part of a playables shelf
                const shelf = getContainingPlayablesShelf(container);
                if (shelf && isPurePlayablesShelf(shelf)) {
                  if (!shelf.dataset.blocked) {
                    shelf.dataset.blocked = 'true';
                    const placeholder = document.createElement('div');
                    placeholder.style.display = 'none';
                    placeholder.dataset.blocked = 'true';
                    shelf.parentNode.insertBefore(placeholder, shelf);
                    shelf.remove();
                  }
                  return;
                }

                if (container && !container.dataset.blocked) {
                  container.dataset.blocked = 'true';
                  if (container.parentNode) {
                    const placeholder = document.createElement('div');
                    placeholder.style.display = 'none';
                    placeholder.dataset.blocked = 'true';
                    container.parentNode.insertBefore(placeholder, container);
                    container.remove();
                  }
                }
              }
            }
          }
        }
      }

      if (shouldCheck) {
        // Throttle scans - only scan every 500ms max
        if (!scanScheduled) {
          scanScheduled = true;
          setTimeout(() => {
            if (isEnabled && !isCurrentPageShorts() && !isCurrentPagePlayables()) {
              blockShortsElements();
              blockPlayablesElements();
            }
            scanScheduled = false;
          }, 500);
        }
      }
    });

    // Start observing with optimized settings
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['href']
    });
  }

  // Handle URL changes (SPA navigation)
  function setupUrlObserver() {
    // Override pushState and replaceState
    const originalPushState = history.pushState;
    const originalReplaceState = history.replaceState;

    history.pushState = function() {
      originalPushState.apply(this, arguments);
      handleUrlChange();
    };

    history.replaceState = function() {
      originalReplaceState.apply(this, arguments);
      handleUrlChange();
    };

    // Listen for popstate events
    window.addEventListener('popstate', handleUrlChange);

    // Check for URL changes every 500ms
    setInterval(() => {
      const currentUrl = window.location.href;
      if (currentUrl !== lastUrl) {
        lastUrl = currentUrl;
        handleUrlChange();
      }
    }, 500);
  }

  // Handle URL changes
  function handleUrlChange() {
    if (!isEnabled) return;

    const currentUrl = window.location.href;
    if (currentUrl !== lastUrl) {
      lastUrl = currentUrl;
    }

    // Reset navigation flag for new page
    hasNavigatedAway = false;

    if (isCurrentPageShorts() || isCurrentPagePlayables()) {
      handleBlockedPageNavigation();
    } else {
      isShortsPage = false;
      isPlayablesPage = false;
      // Block any blocked content that might have loaded
      blockBlockedContent();
    }
  }

  // Handle click events on blocked links
  function setupClickHandler() {
    document.addEventListener('click', (e) => {
      if (!isEnabled) return;

      // Check if clicked element or its parent is a blocked link
      let target = e.target;
      while (target && target !== document) {
        if (target.tagName === 'A') {
          const href = target.getAttribute('href');
          if (href && (isShortsUrl(href) || isPlayablesUrl(href))) {
            e.preventDefault();
            e.stopPropagation();
            
            // Redirect to YouTube home
            window.location.href = 'https://www.youtube.com/';
            return false;
          }
        }
        target = target.parentElement;
      }
    }, true);
  }

  // Listen for storage changes
  function setupStorageListener() {
    chrome.storage.onChanged.addListener((changes, namespace) => {
      if (namespace === 'local' && changes[STORAGE_KEY]) {
        const newValue = changes[STORAGE_KEY].newValue;
        isEnabled = newValue !== undefined ? newValue : true;
        
        if (!isEnabled) {
          // Restore blocked elements
          restoreBlockedElements();
        } else {
          // Re-block blocked content
          if (isCurrentPageShorts() || isCurrentPagePlayables()) {
            handleBlockedPageNavigation();
          } else {
            blockBlockedContent();
          }
        }
      }
    });
  }

  // Listen for messages from popup
  function setupMessageListener() {
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (message.action === 'toggleBlocker') {
        isEnabled = message.enabled;
        
        if (!isEnabled) {
          restoreBlockedElements();
        } else {
          if (isCurrentPageShorts() || isCurrentPagePlayables()) {
            handleBlockedPageNavigation();
          } else {
            blockBlockedContent();
          }
        }
        sendResponse({ success: true });
      }
      return true;
    });
  }

  // Initialize
  function init() {
    // Setup message listener first
    setupMessageListener();

    // Load enabled state
    loadEnabledState();

    // Setup storage listener
    setupStorageListener();

    // Setup observers if enabled
    if (isEnabled) {
      // Check if we're on a blocked page immediately
      if (isCurrentPageShorts() || isCurrentPagePlayables()) {
        handleBlockedPageNavigation();
        return;
      }

      // Block existing blocked content
      blockBlockedContent();

      // Setup observers
      if (document.body) {
        setupMutationObserver();
        setupUrlObserver();
        setupClickHandler();
      } else {
        // Wait for body to be ready
        const bodyObserver = new MutationObserver(() => {
          if (document.body) {
            bodyObserver.disconnect();
            setupMutationObserver();
            setupUrlObserver();
            setupClickHandler();
          }
        });
        bodyObserver.observe(document.documentElement, {
          childList: true,
          subtree: true
        });
      }

      // Initial cleanup after page loads
      window.addEventListener('load', () => {
        if (isEnabled && !isCurrentPageShorts() && !isCurrentPagePlayables()) {
          setTimeout(() => {
            blockShortsElements();
            blockPlayablesElements();
          }, 200);
        }
      });

      // Periodic cleanup for dynamic content (reduced frequency)
      setInterval(() => {
        if (isEnabled && !isCurrentPageShorts() && !isCurrentPagePlayables()) {
          blockBlockedContent();
        }
      }, 5000);
    }
  }

  // Start when DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // Clean up on page unload
  window.addEventListener('unload', () => {
    if (observer) {
      observer.disconnect();
    }
    if (blockTimeout) {
      clearTimeout(blockTimeout);
    }
  });

})();