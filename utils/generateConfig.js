// generateConfig.js - OB2 LoliScript Generator with Toggleable Capture/Parse Logic

export function generateConfig(requests, options = { includeCapture: true, includeParseHint: true }) {
  try {
    if (!Array.isArray(requests) || requests.length === 0) return "";

    const blocks = requests.map((request, index) => {
      if (!request.url || !request.method) return null;

      const lines = [`# REQUEST BLOCK ${index + 1}`];
      lines.push(`REQUEST ${request.method.toUpperCase()} "${sanitize(request.url)}" AutoRedirect=FALSE`);

      if (request.method.toUpperCase() === "GET" && request.url.includes("?")) {
        const query = request.url.split("?")[1];
        lines.push(`  QUERY_PARAMS "${sanitize(query)}"`);
      }

      if (request.method.toUpperCase() === "POST" && request.body) {
        lines.push(`  CONTENT "${sanitize(request.body)}"`);
      }

      const contentType = request.headers?.find(h => h.name?.toLowerCase() === "content-type")?.value;
      lines.push(`  CONTENTTYPE "${sanitize(contentType || 'application/x-www-form-urlencoded')}"`);

      const tokenPatterns = [/csrf/i, /auth/i, /bearer/i, /token/i];
      const tokenComments = new Set();
      const foundTokens = new Set();

      const bodyMatches = (request.body || "").match(/([a-zA-Z0-9_]*token[a-zA-Z0-9_]*)=([^&\s"]+)/gi);
      if (bodyMatches) {
        bodyMatches.forEach(tokenStr => {
          const [name] = tokenStr.split("=");
          tokenComments.add(name);
          foundTokens.add(name);
        });
      }

      request.cookies?.forEach(({ name }) => {
        if (tokenPatterns.some(p => p.test(name))) {
          tokenComments.add(name);
          foundTokens.add(name);
        }
      });

      if (tokenComments.size > 0) {
        lines.push(`# 🔒 Token fields detected:`);
        tokenComments.forEach(name => lines.push(`# - ${name}`));
      }

      request.cookies?.forEach(({ name, value }) => {
        if (name && value) lines.push(`  COOKIE "${sanitize(name)}: ${sanitize(value)}"`);
      });

      request.headers?.filter(h => h.name && !["content-length", "host"].includes(h.name.toLowerCase()))
        .forEach(({ name, value }) => {
          if (name && value) lines.push(`  HEADER "${sanitize(name)}: ${sanitize(value)}"`);
        });

      if (options.includeCapture && foundTokens.size > 0) {
        lines.push(`# 📥 Suggested CAPTURE blocks:`);
        foundTokens.forEach(token => {
          lines.push(`CAPTURE ${token.toUpperCase()} = REGEX(input, "${token}=([^\"&]+)")`);
        });
      }

      if (options.includeParseHint) {
        lines.push(`# 🧩 Insert custom PARSE blocks if needed`);
        lines.push(`# PARSE result = JSON("path.to.value")`);
      }

      return lines.join("\n");
    });

    return blocks.filter(Boolean).join("\n\n").trim();
  } catch (err) {
    console.error("❌ Error in generateConfig:", err);
    return "";
  }
}

function sanitize(str) {
  return String(str || "")
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/[\n\r]+/g, " ")
    .replace(/[\t]+/g, " ")
    .trim();
}