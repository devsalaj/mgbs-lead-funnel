/**
 * ============================================================================
 * MGBS Inc. - Headless CMS Content Synchronizer (Google Sheets Live Sync)
 * File: js/content-sync.js
 * 
 * Capabilities:
 * - 0ms Instant Cold Start: Loads cached text from localStorage immediately
 * - Stale-While-Revalidate: Background fetch to Google Apps Script endpoint
 * - Zero-loss fallback: Preserves static HTML defaults if offline or network lag
 * - Dynamic attribute mapping via [data-content-key]
 * ============================================================================
 */

(function () {
  const CACHE_VERSION = 'v9.3';
  const CACHE_VERSION_KEY = 'mgbs_website_cache_version';
  const CONTENT_CACHE_KEY = 'mgbs_website_content_cache';
  const SETTINGS_CACHE_KEY = 'mgbs_website_settings_cache';
  const ENDPOINT = "https://script.google.com/macros/s/AKfycbz7LoJa8i_6quvvuMvnjRXn2cHOYFQKNgzPRuCSuPCT8Sj7TGshYGc29qXu7ayFbeVX3g/exec";

  /**
   * Apply settings dictionary and notify reactive components (PayPal SDK, Auth)
   */
  function applySettings(settings) {
    if (!settings || typeof settings !== 'object') return;
    window.MGBS_CURRENT_SETTINGS = settings;
    try {
      localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify(settings));
    } catch (sErr) {
      console.warn('[SettingsSync] Cache write warning:', sErr);
    }
    try {
      window.dispatchEvent(new CustomEvent('mgbs:settings-synced', { detail: settings }));
    } catch (evErr) {
      console.warn('[SettingsSync] CustomEvent dispatch error:', evErr);
    }
  }

  /**
   * Initialize instant settings restoration from client cache
   */
  function initCachedSettings() {
    try {
      const cached = localStorage.getItem(SETTINGS_CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed) {
          applySettings(parsed);
        }
      }
    } catch (e) {
      console.warn('[SettingsSync] Cache read error:', e);
    }
  }

  /**
   * Apply content dictionary to DOM elements with [data-content-key]
   */
  function applyContent(content) {
    if (!content || typeof content !== 'object') return;

    // Harmonize credentials: treat about_cred_* as authoritative for both Hero Card & About section
    for (let i = 1; i <= 4; i++) {
      if (content[`about_cred_${i}`]) {
        content[`hero_pill_${i}`] = content[`about_cred_${i}`];
      }
    }

    const elements = document.querySelectorAll('[data-content-key]');
    elements.forEach(el => {
      const key = el.getAttribute('data-content-key');
      const val = content[key];
      if (val && typeof val === 'string' && val.trim() !== '') {
        const trimmedVal = val.trim();
        // If element is a mailto link, keep href in sync
        if (el.tagName === 'A' && el.getAttribute('href') && el.getAttribute('href').startsWith('mailto:')) {
          el.href = 'mailto:' + trimmedVal;
        }

        // If element contains structured inner HTML tags like <br> or <strong>, support safe HTML
        if (trimmedVal.indexOf('<') !== -1 && trimmedVal.indexOf('>') !== -1) {
          if (el.innerHTML !== trimmedVal) {
            el.innerHTML = trimmedVal;
          }
        } else {
          if (el.textContent.trim() !== trimmedVal) {
            el.textContent = trimmedVal;
          }
        }
      }
    });

    // Expose in-memory content map and notify reactive components (CTEx Tiers, Audio, Dock)
    window.MGBS_CURRENT_CONTENT = content;
    try {
      window.dispatchEvent(new CustomEvent('mgbs:content-synced', { detail: content }));
    } catch (evErr) {
      console.warn('[ContentSync] CustomEvent dispatch error:', evErr);
    }
  }

  /**
   * Initialize instant cache restoration (with automatic cache version invalidation)
   */
  function initCachedContent() {
    try {
      const storedVersion = localStorage.getItem(CACHE_VERSION_KEY);
      if (storedVersion !== CACHE_VERSION) {
        // Stale or legacy cache detected: purge immediately to prevent showing outdated copy
        localStorage.removeItem(CONTENT_CACHE_KEY);
        localStorage.removeItem(SETTINGS_CACHE_KEY);
        localStorage.setItem(CACHE_VERSION_KEY, CACHE_VERSION);
        return;
      }

      const cached = localStorage.getItem(CONTENT_CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && parsed.content) {
          applyContent(parsed.content);
        }
      }
    } catch (e) {
      console.warn('[ContentSync] Cache read error:', e);
    }
  }

  /**
   * Asynchronously fetch latest content from Google Apps Script / Google Sheets
   */
  function fetchRemoteContent() {
    const url = `${ENDPOINT}?action=get_content&t=${Date.now()}`;

    fetch(url, {
      method: 'GET',
      headers: {
        'Accept': 'application/json'
      }
    })
    .then(res => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    })
    .then(data => {
      if (data && data.status === 'success') {
        if (data.content) {
          applyContent(data.content);
          try {
            localStorage.setItem(CONTENT_CACHE_KEY, JSON.stringify(data));
            localStorage.setItem(CACHE_VERSION_KEY, CACHE_VERSION);
          } catch (storageErr) {
            console.warn('[ContentSync] Cache write warning:', storageErr);
          }
        }
        if (data.settings) {
          applySettings(data.settings);
        }
      }
    })
    .catch(err => {
      // Graceful offline degradation - static HTML remains intact
      console.info('[ContentSync] Background sync notice (using cached/static text):', err.message);
    });
  }

  // Restore cached content and settings immediately on DOM parse
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      initCachedContent();
      initCachedSettings();
      fetchRemoteContent();
    });
  } else {
    initCachedContent();
    initCachedSettings();
    fetchRemoteContent();
  }

  // Expose global helper for manual refresh / testing
  window.MGBSContentSync = {
    refresh: fetchRemoteContent,
    apply: applyContent,
    applySettings: applySettings
  };
})();
