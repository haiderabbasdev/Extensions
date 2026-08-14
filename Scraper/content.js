// content.js

// State management
let scrapedResults = [];
let seenBusinessNames = new Set();
let isScraping = false;
let scrollAttempts = 0;
let previousScrollHeight = 0;
let noChangeCount = 0;
let scrapingInterval = null;
let targetCount = 50;
let maxScrollAttempts = 200;
let consecutiveNoChange = 0;
let lastScrollTop = 0;
let currentSessionId = null;

console.log('Google Maps Lead Scraper content script loaded');
console.log('Current URL:', window.location.href);

// Listen for messages from the popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  console.log('Message received:', request);
  
  if (request.action === 'startScrape') {
    if (isScraping) {
      sendResponse({ success: false, error: 'Scraping already in progress' });
      return true;
    }
    
    console.log('Starting NEW scrape - RESET EVERYTHING');
    
    // FIX: Kill any zombie interval from previous crashed/stuck session
    if (scrapingInterval) {
      console.log('Cleaning up zombie interval');
      clearInterval(scrapingInterval);
      scrapingInterval = null;
    }
    
    // FORCE RESET - Clear all data
    scrapedResults = [];
    seenBusinessNames = new Set();
    isScraping = true;
    scrollAttempts = 0;
    previousScrollHeight = 0;
    noChangeCount = 0;
    consecutiveNoChange = 0;
    lastScrollTop = 0;
    currentSessionId = request.sessionId || Date.now().toString();
    
    // Set target count from request
    targetCount = request.targetCount || 50;
    maxScrollAttempts = Math.min(targetCount * 3, 300);
    
    console.log('Reset complete. Session:', currentSessionId);
    console.log('Target:', targetCount);
    console.log('scrapedResults length:', scrapedResults.length);
    
    // Start the scraping process
    startScraping()
      .then(() => {
        isScraping = false;
        sendResponse({ success: true, count: scrapedResults.length });
      })
      .catch(error => {
        isScraping = false;
        console.error('Scraping error:', error);
        chrome.runtime.sendMessage({ action: 'scrapeError', error: error.message });
        sendResponse({ success: false, error: error.message });
      });
    
    return true;
  }
  
  if (request.action === 'stopScrape') {
    console.log('Stop scrape requested');
    isScraping = false;
    if (scrapingInterval) {
      clearInterval(scrapingInterval);
      scrapingInterval = null;
    }
    sendResponse({ success: true });
    return true;
  }
  
  if (request.action === 'ping') {
    sendResponse({ success: true, message: 'Content script is active', url: window.location.href });
    return true;
  }
});

async function startScraping() {
  console.log(`Starting scrape process with target: ${targetCount} leads...`);
  
  let feed = await findResultsPanel();
  
  if (!feed) {
    console.error('Could not find results panel');
    throw new Error('Results panel not found. Make sure you are on a Google Maps search results page with results loaded.');
  }
  
  console.log('Found results panel');
  
  // FIX 2: Reset scroll position to top for fresh scrape
  feed.scrollTop = 0;
  previousScrollHeight = feed.scrollHeight;
  await randomDelay(800, 1200);
  console.log('Scroll position reset to top');
  
  // Initial extraction
  await extractCurrentBatch(feed);
  
  // Check if we already have enough
  if (scrapedResults.length >= targetCount) {
    console.log(`Already have ${scrapedResults.length} leads, target reached`);
    await finalExtraction(feed);
    return;
  }
  
  // Auto-scroll and extract using interval
  return new Promise((resolve, reject) => {
    scrapingInterval = setInterval(async () => {
      // FIX 3: CRITICAL - Try-catch to prevent zombie interval
      try {
        if (!isScraping) {
          clearInterval(scrapingInterval);
          scrapingInterval = null;
          resolve();
          return;
        }
        
        // Check if we've reached the target
        if (scrapedResults.length >= targetCount) {
          console.log(`Target reached: ${scrapedResults.length}/${targetCount} leads`);
          clearInterval(scrapingInterval);
          scrapingInterval = null;
          await finalExtraction(feed);
          resolve();
          return;
        }
        
        scrollAttempts++;
        
        // Safety limit
        if (scrollAttempts > maxScrollAttempts) {
          console.log(`Max scroll attempts (${maxScrollAttempts}) reached`);
          clearInterval(scrapingInterval);
          scrapingInterval = null;
          await finalExtraction(feed);
          resolve();
          return;
        }
        
        const currentHeight = feed.scrollHeight;
        const currentScrollTop = feed.scrollTop;
        
        // Check if height changed
        if (currentHeight > previousScrollHeight) {
          consecutiveNoChange = 0;
          console.log(`Scroll height increased: ${previousScrollHeight} → ${currentHeight}`);
          previousScrollHeight = currentHeight;
        } else {
          consecutiveNoChange++;
          console.log(`No height change (${consecutiveNoChange}/8)`);
          
          // If no change for 8 attempts, try a different approach
          if (consecutiveNoChange >= 8) {
            console.log('Trying to scroll to bottom to trigger more loading...');
            feed.scrollTop = feed.scrollHeight;
            await randomDelay(2000, 3000);
            
            // Check if height changed after scrolling to bottom
            if (feed.scrollHeight > currentHeight) {
              consecutiveNoChange = 0;
              previousScrollHeight = feed.scrollHeight;
              console.log('New content loaded after scrolling to bottom');
            } else {
              console.log('No new content loaded. Scraping complete.');
              clearInterval(scrapingInterval);
              scrapingInterval = null;
              await finalExtraction(feed);
              resolve();
              return;
            }
          }
        }
        
        // Calculate scroll increment - smaller increments to load more gradually
        const scrollIncrement = 300 + Math.random() * 200;
        const newScrollTop = Math.min(feed.scrollTop + scrollIncrement, feed.scrollHeight - feed.clientHeight);
        
        // Smooth scroll
        feed.scrollTo({
          top: newScrollTop,
          behavior: 'smooth'
        });
        
        console.log(`Scrolled to ${Math.round(newScrollTop)}/${feed.scrollHeight}, attempt ${scrollAttempts}, found ${scrapedResults.length}/${targetCount}`);
        
        // Wait for new content to load with random delay
        await randomDelay(1500, 2500);
        
        // Check if scroll actually moved
        if (Math.abs(feed.scrollTop - lastScrollTop) < 50) {
          console.log('Scroll not moving, trying to force scroll...');
          feed.scrollTop += 200;
          await randomDelay(1000, 1500);
        }
        lastScrollTop = feed.scrollTop;
        
        // Extract any new business cards
        const found = await extractCurrentBatch(feed);
        
        // If we found nothing and we've been scrolling for a while, check if we're done
        if (found === 0 && scrollAttempts > 10) {
          console.log('No new cards found, but continuing to scroll...');
        }
        
      } catch (err) {
        // CRITICAL: Without this, an error here leaves isScraping stuck true forever
        // and the interval keeps running as a zombie with stale data.
        console.error('Scrape tick error, aborting cleanly:', err);
        clearInterval(scrapingInterval);
        scrapingInterval = null;
        isScraping = false;
        reject(err);
      }
      
    }, 2000);
  });
}

async function findResultsPanel() {
  const selectors = [
    'div[role="feed"]',
    'div[role="main"] div[role="feed"]',
    'div[data-testid="results-list"]',
    'div[class*="section-result"]',
    'div[class*="Nv2PK"]',
    'div[class*="lI9IFe"]',
    'div[class*="m6QErb"]',
    'div[class*="Hl2XWc"]',
    'div[class*="DxyBCb"]'
  ];
  
  let feed = null;
  
  await randomDelay(1000, 2000);
  
  for (const selector of selectors) {
    try {
      const element = document.querySelector(selector);
      if (element) {
        console.log(`Found results panel with selector: ${selector}`);
        feed = element;
        break;
      }
    } catch (e) {
      // Skip invalid selectors
    }
  }
  
  if (!feed) {
    console.log('Trying to find scrollable container...');
    const scrollables = document.querySelectorAll('[style*="overflow"][style*="scroll"], [class*="scroll"]');
    for (const el of scrollables) {
      if (el.scrollHeight > el.clientHeight && el.children.length > 10) {
        console.log('Found scrollable container with many children');
        feed = el;
        break;
      }
    }
  }
  
  return feed;
}

async function finalExtraction(feed) {
  console.log('Running final extraction pass...');
  await extractCurrentBatch(feed, true);
  
  // Send final results
  chrome.runtime.sendMessage({ 
    action: 'scrapeComplete', 
    leads: scrapedResults,
    total: scrapedResults.length,
    target: targetCount
  });
  
  console.log(`Scraping complete. Found ${scrapedResults.length} unique businesses.`);
}

async function extractCurrentBatch(container, isFinalPass = false) {
  if (!container) {
    console.warn('No container provided for extraction');
    return 0;
  }
  
  // Get all business cards
  const cardSelectors = [
    'div[role="article"]',
    'div[class*="section-result"]',
    'div[class*="Nv2PK"]',
    'a[class*="hfpxzc"]',
    'div[class*="lI9IFe"]',
    'div[class*="m6QErb"]',
    'li[role="listitem"]'
  ];
  
  let businessCards = [];
  
  for (const selector of cardSelectors) {
    try {
      const cards = container.querySelectorAll(selector);
      if (cards && cards.length > 0) {
        businessCards = cards;
        console.log(`Found ${cards.length} cards with selector: ${selector}`);
        break;
      }
    } catch (e) {
      // Skip invalid selectors
    }
  }
  
  // If still no cards, try to get all divs with place data
  if (businessCards.length === 0) {
    console.log('Trying to find cards by data attributes...');
    const allDivs = container.querySelectorAll('div');
    const cardSet = new Set();
    for (const div of allDivs) {
      if (div.getAttribute('aria-label') && div.getAttribute('aria-label').includes('Star')) {
        const card = div.closest('div[role="article"]') || div.closest('div[class*="result"]') || div.parentElement;
        if (card) {
          cardSet.add(card);
        }
      }
    }
    businessCards = Array.from(cardSet);
    console.log(`Found ${businessCards.length} cards by data attributes`);
  }
  
  if (businessCards.length === 0) {
    console.warn('No business cards found in container');
    return 0;
  }
  
  let newCardsFound = 0;
  
  for (const card of businessCards) {
    // Check if we should stop
    if (!isScraping && !isFinalPass) break;
    if (scrapedResults.length >= targetCount && !isFinalPass) break;
    
    const lead = extractLeadData(card);
    
    // Skip if no business name or already seen
    if (!lead.businessName) {
      continue;
    }
    
    if (seenBusinessNames.has(lead.businessName)) {
      continue;
    }
    
    // Add to results
    seenBusinessNames.add(lead.businessName);
    scrapedResults.push(lead);
    newCardsFound++;
    console.log(`Found: ${lead.businessName.substring(0, 30)}${lead.businessName.length > 30 ? '...' : ''} | Phone: ${lead.phone || 'N/A'} | Website: ${lead.website ? 'Yes' : 'No'} (${scrapedResults.length}/${targetCount})`);
  }
  
  // Send live count update if new cards were found
  if (newCardsFound > 0) {
    console.log(`Found ${newCardsFound} new businesses (total: ${scrapedResults.length}/${targetCount})`);
    chrome.runtime.sendMessage({ 
      action: 'countUpdate', 
      count: scrapedResults.length,
      newCount: newCardsFound,
      target: targetCount,
      leads: scrapedResults
    });
  }
  
  return newCardsFound;
}

function extractLeadData(card) {
  const lead = {
    businessName: null,
    phone: null,
    website: null
  };
  
  try {
    const fullText = card.textContent;
    const lines = fullText.split('\n').map(l => l.trim()).filter(l => l);
    
    // 1. Business Name
    if (card.getAttribute('aria-label')) {
      const label = card.getAttribute('aria-label');
      if (label.includes('Star')) {
        const nameMatch = label.match(/^(.*?)(?:\s*[\d.]+\s*stars?|\s*★)/i);
        if (nameMatch) {
          lead.businessName = nameMatch[1].trim();
        }
      } else {
        lead.businessName = label;
      }
    }
    
    if (!lead.businessName) {
      const headingSelectors = [
        'h3',
        '.fontHeadlineSmall',
        '[class*="heading"]',
        'span[role="heading"]',
        'a[class*="hfpxzc"]',
        '.fontBodyMedium',
        '[class*="title"]'
      ];
      
      for (const selector of headingSelectors) {
        try {
          const elements = card.querySelectorAll(selector);
          for (const el of elements) {
            const text = el.textContent.trim();
            if (text && text.length > 2 && text.length < 100 && !text.match(/^[\d.]+\s*stars?/i)) {
              lead.businessName = text;
              break;
            }
          }
          if (lead.businessName) break;
        } catch (e) {
          // Skip invalid selectors
        }
      }
    }
    
    if (!lead.businessName && lines.length > 0) {
      for (const line of lines) {
        if (!line.match(/^[\d.]+\s*stars?/i) && 
            !line.match(/^[\d\s,]+$/) && 
            !line.match(/^[\+]?[(]?[0-9]/) &&
            !line.includes('★') &&
            line.length > 2) {
          lead.businessName = line;
          break;
        }
      }
    }
    
    // 2. Phone Number
    const phoneMatch = fullText.match(/[\+]?[(]?[0-9]{1,4}[)]?[\s\.\-]?[0-9]{2,4}[\s\.\-]?[0-9]{2,4}[\s\.\-]?[0-9]{2,4}/);
    if (phoneMatch) {
      lead.phone = phoneMatch[0];
    }
    
    // 3. Website - ACCURATE DETECTION
    let websiteUrl = null;
    
    // Method 1: Look for explicit website links
    const websiteSelectors = [
      'a[data-value*="http"]',
      'a[href*="http"]',
      '[class*="website"] a',
      '[class*="link"] a'
    ];
    
    for (const selector of websiteSelectors) {
      try {
        const webElements = card.querySelectorAll(selector);
        for (const el of webElements) {
          let url = el.getAttribute('data-value') || el.getAttribute('href');
          if (url) {
            url = url.trim();
            if ((url.startsWith('http') || url.startsWith('www')) && 
                !url.includes('google.com') && 
                !url.includes('maps.app') &&
                !url.includes('goo.gl') &&
                !url.includes('g.page')) {
              websiteUrl = url;
              break;
            }
          }
        }
        if (websiteUrl) break;
      } catch (e) {
        // Skip invalid selectors
      }
    }
    
    // Method 2: Look for website text patterns
    if (!websiteUrl) {
      const websitePatterns = [
        /(?:https?:\/\/)?(?:www\.)?([a-zA-Z0-9-]+)\.(?:com|in|org|net|io|co\.in|co\.uk)\b/i,
        /website[:\s]+([^\s]+)/i,
        /web[:\s]+([^\s]+)/i,
        /www\.[a-zA-Z0-9-]+\.[a-z]{2,}/i
      ];
      
      for (const pattern of websitePatterns) {
        const match = fullText.match(pattern);
        if (match) {
          let url = match[1] || match[0];
          if (!url.match(/^[\d.]+$/) && !url.match(/^[\d,]+$/)) {
            if (!url.startsWith('http') && !url.startsWith('www')) {
              url = 'www.' + url;
            }
            if (!url.startsWith('http')) {
              url = 'https://' + url;
            }
            if (!url.includes('google.com') && !url.includes('maps.app')) {
              websiteUrl = url;
              break;
            }
          }
        }
      }
    }
    
    // Method 3: Check for "Website" button or link text
    if (!websiteUrl) {
      const allLinks = card.querySelectorAll('a');
      for (const link of allLinks) {
        const linkText = link.textContent.toLowerCase().trim();
        const href = link.getAttribute('href') || '';
        
        if (linkText.includes('website') || 
            linkText.includes('site') || 
            linkText.includes('web') ||
            linkText.includes('visit') ||
            linkText.includes('more')) {
          
          if (href && (href.startsWith('http') || href.startsWith('www'))) {
            if (!href.includes('google.com') && !href.includes('maps.app')) {
              websiteUrl = href;
              break;
            }
          }
        }
      }
    }
    
    if (websiteUrl) {
      lead.website = websiteUrl;
    }
    
  } catch (error) {
    console.warn('Error extracting lead data:', error);
  }
  
  return lead;
}

function randomDelay(min = 800, max = 2000) {
  const delay = Math.floor(Math.random() * (max - min + 1)) + min;
  return new Promise(resolve => setTimeout(resolve, delay));
}

console.log('Content script ready');