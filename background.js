// background.js - Unified Supabase + OB2 Request Recorder (Manifest V3 compliant)
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js/+esm';
import { parseResponse } from './utils/parse.js';
import { generateConfig } from './utils/generateConfig.js';
import { handleErrors } from './utils/errorHandler.js';

const supabase = createClient(
  'https://rvklpyvnagrinwqpaegx.supabase.co',
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJ2a2xweXZuYWdyaW53cXBhZWd4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDQ1NDM0MDgsImV4cCI6MjA2MDExOTQwOH0.nGeHzzSVnkKt86sUmFOsIvgiX2RnPcYBYGKHowJMpgE'
);

let recordedRequests = [];
let extractedTokens = {};

async function injectContentScript() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id && chrome.scripting) {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['content.js']
      });
      console.log('✅ content.js injected');
    } else {
      throw new Error('chrome.scripting not available');
    }
  } catch (error) {
    console.error('🚫 Injection failed:', error);
  }
}

chrome.webRequest.onBeforeRequest.addListener(
  (details) => {
    try {
      const body = details.method === 'POST' && details.requestBody?.raw?.[0]?.bytes
        ? new TextDecoder().decode(details.requestBody.raw[0].bytes)
        : null;

      recordedRequests.push({
        url: details.url,
        method: details.method,
        body,
        headers: []
      });
    } catch (error) {
      handleErrors(error);
    }
  },
  { urls: ['<all_urls>'] },
  ['requestBody']
);

chrome.webRequest.onBeforeSendHeaders.addListener(
  (details) => {
    const req = recordedRequests.find(r => r.url === details.url && r.method === details.method);
    if (req) req.headers = details.requestHeaders || [];
  },
  { urls: ['<all_urls>'] },
  ['requestHeaders', 'extraHeaders']
);

chrome.webRequest.onCompleted.addListener(
  async (details) => {
    try {
      const cookies = await chrome.cookies.getAll({ url: details.url });
      recordedRequests.push({
        url: details.url,
        statusCode: details.statusCode,
        cookies: cookies.map(c => ({ name: c.name, value: c.value })),
        responseHeaders: details.responseHeaders || []
      });
    } catch (error) {
      handleErrors(error);
    }
  },
  { urls: ['<all_urls>'] },
  ['responseHeaders']
);

async function saveRequests() {
  try {
    await chrome.storage.local.set({ recordedRequests });
    console.log('💾 Requests saved locally');
  } catch (error) {
    handleErrors(error);
  }
}

async function generateOBConfig() {
  try {
    const { recordedRequests, extractedTokens: stored } = await chrome.storage.local.get(['recordedRequests', 'extractedTokens']);
    extractedTokens = stored || {};
    if (!recordedRequests?.length) throw new Error('No requests recorded');

    let config = '';
    for (const req of recordedRequests) {
      if (req.method !== 'POST') continue;

      const contentType = req.responseHeaders?.find(h => h.name.toLowerCase() === 'content-type')?.value;
      const parsed = parseResponse(req.body, contentType);

      if (parsed?.csrf_token || extractedTokens?.csrf_token)
        config += `# CSRF: ${parsed?.csrf_token || extractedTokens.csrf_token}\n`;

      if (parsed?.auth_token || extractedTokens?.auth_token)
        config += `# Auth: ${parsed?.auth_token || extractedTokens.auth_token}\n`;

      config += `REQUEST POST \"${req.url}\" AutoRedirect=FALSE\n`;
      config += `  CONTENT \"${sanitize(req.body)}\"\n`;
      config += `  CONTENTTYPE \"${contentType || 'application/x-www-form-urlencoded'}\"\n`;

      req.cookies?.forEach(c => {
        config += `  COOKIE \"${sanitize(c.name)}: ${sanitize(c.value)}\"\n`;
      });

      req.headers?.forEach(h => {
        config += `  HEADER \"${sanitize(h.name)}: ${sanitize(h.value)}\"\n`;
      });

      config += '\n';
    }

    chrome.runtime.sendMessage({ action: 'configGenerated', config });
  } catch (error) {
    handleErrors(error);
  }
}

chrome.runtime.onMessage.addListener(async (message, sender, sendResponse) => {
  try {
    switch (message.action) {
      case 'extractedTokens':
        extractedTokens = message.tokens;
        await chrome.storage.local.set({ extractedTokens });
        break;

      case 'saveRequests':
        await injectContentScript();
        await saveRequests();
        break;

      case 'generateConfig':
        await generateOBConfig();
        break;

      case 'saveToSupabase': {
        const { content, format } = message;
        const { error } = await supabase.from('configs').insert([{ content, format }]);
        return sendResponse(error ? { success: false, error: error.message } : { success: true });
      }

      case 'loadConfigs': {
        const { data, error } = await supabase.from('configs').select('*').order('created_at', { ascending: false });
        return sendResponse(error ? { success: false, error: error.message } : { success: true, data });
      }

      default:
        return sendResponse({ success: false, error: 'Unknown action' });
    }
  } catch (err) {
    console.error('❌ background.js error:', err);
    return sendResponse({ success: false, error: err.message });
  }
});

function sanitize(str) {
  return String(str || '').replace(/\\/g, '\\\\').replace(/\"/g, '\\\"').replace(/[\n\r]/g, '');
}
