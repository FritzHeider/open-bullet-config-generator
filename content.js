// content.js - Token Extractor with DOM, Script, Inline & Global Scope Awareness
(() => {
  const tokenRegexInline = /window\.(\w+)\s*=\s*["']([^"']+)["']/g;
  const tokenRegexScript = /['"](csrf_token|auth_token|session|access_token|jwt|token|bearer)['"]\s*:\s*['"]([^'"]+)['"]/g;
  const tokenKeywords = ["csrf", "auth", "token", "session", "jwt", "access"];

  function extractTokens() {
    const tokens = {};

    try {
      // 🔍 Hidden inputs
      document.querySelectorAll('input[type="hidden"]').forEach(input => {
        if (input.name && input.value) tokens[input.name] = input.value;
      });

      // 🔍 Meta tags
      document.querySelectorAll('meta[name]').forEach(meta => {
        const name = meta.getAttribute("name");
        const content = meta.getAttribute("content");
        if (name && content) tokens[name] = content;
      });

      // 🔍 Inline window.* variables
      const html = document.body.innerHTML;
      let match;
      while ((match = tokenRegexInline.exec(html))) {
        const [, key, value] = match;
        if (key && value) tokens[key] = value;
      }

      // 🔍 Token-like keys from inline scripts
      document.querySelectorAll("script").forEach(script => {
        let match;
        while ((match = tokenRegexScript.exec(script.textContent))) {
          tokens[match[1]] = match[2];
        }
      });

      // 🔍 Global window.* object inspection
      Object.keys(window).forEach(key => {
        if (tokenKeywords.some(kw => key.toLowerCase().includes(kw))) {
          try {
            const val = window[key];
            if (typeof val === "string" && val.length > 10) tokens[key] = val;
          } catch (err) {
            console.warn(`Cannot access window.${key}`, err);
          }
        }
      });

      if (Object.keys(tokens).length) {
        console.log("🧠 Extracted Tokens:", tokens);
        chrome.runtime.sendMessage({ action: "extractedTokens", tokens });
      }
    } catch (error) {
      console.error("❌ Token extraction failed:", error);
    }
  }

  // React to DOM changes (AJAX/SPA)
  const observer = new MutationObserver(() => extractTokens());
  observer.observe(document.body, { childList: true, subtree: true });

  // Initial token pass
  extractTokens();
})();
