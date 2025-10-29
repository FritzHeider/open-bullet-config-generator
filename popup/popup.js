// popup.js - Full Extension Script with HAR Import, Format Toggle, Supabase Sync, Config Manager, Builder + Recording

document.addEventListener("DOMContentLoaded", () => {
  const preview = document.getElementById("preview");
  const builderTab = document.getElementById("builder");
  const configsTab = document.getElementById("configs");
  const startBtn = document.getElementById("start");
  const stopBtn = document.getElementById("stop");

  // === Manual Builder ===
  const manualForm = document.createElement("form");
  manualForm.innerHTML = `
    <input type="text" placeholder="URL" id="manual-url" required />
    <select id="manual-method">
      <option value="GET">GET</option>
      <option value="POST">POST</option>
    </select>
    <textarea id="manual-body" placeholder="Request Body (optional)"></textarea>
    <input type="text" id="manual-headers" placeholder="Headers (key:value, comma separated)" />
    <input type="text" id="manual-cookies" placeholder="Cookies (key=value; key2=value2)" />
    <button type="submit">➕ Add Request Block</button>
  `;
  builderTab?.appendChild(manualForm);

  const formatToggle = document.createElement("select");
  formatToggle.innerHTML = `
    <option value="loli">LoliScript</option>
    <option value="json">OB2 JSON</option>
  `;
  formatToggle.style.margin = "10px 0";

  const harInput = document.createElement("input");
  harInput.type = "file";
  harInput.accept = ".har,application/json";
  harInput.style.margin = "10px 0";

  const saveBtn = document.createElement("button");
  saveBtn.textContent = "💾 Save to Supabase";
  saveBtn.style.margin = "10px 0";

  builderTab?.appendChild(document.createElement("hr"));
  builderTab?.appendChild(formatToggle);
  builderTab?.appendChild(harInput);
  builderTab?.appendChild(saveBtn);

  manualForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const url = document.getElementById("manual-url").value;
    const method = document.getElementById("manual-method").value;
    const body = document.getElementById("manual-body").value;
    const headers = document.getElementById("manual-headers").value;
    const cookies = document.getElementById("manual-cookies").value;

    let block = `REQUEST ${method} \"${url}\" AutoRedirect=FALSE\n`;
    if (method === "POST" && body) {
      block += `  CONTENT \"${body.replace(/\n/g, ' ')}\"\n`;
      block += `  CONTENTTYPE \"application/x-www-form-urlencoded\"\n`;
    }
    headers.split(",").forEach(h => {
      const [k, v] = h.split(":").map(t => t.trim());
      if (k && v) block += `  HEADER \"${k}: ${v}\"\n`;
    });
    cookies.split(";").forEach(c => {
      const [k, v] = c.split("=").map(t => t.trim());
      if (k && v) block += `  COOKIE \"${k}: ${v}\"\n`;
    });
    block += `\n`;
    preview.textContent += block;
    updateStatus("✅ Block added.", "success");
    manualForm.reset();
  });

  harInput.addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const har = JSON.parse(reader.result);
        if (!har.log?.entries) return updateStatus("❌ Invalid HAR format.", "error");
        const entries = har.log.entries;
        const isJSON = formatToggle.value === "json";
        let config = isJSON ? [] : "";

        entries.forEach(({ request }) => {
          if (!request.url || !request.method) return;
          if (isJSON) {
            const block = {
              type: "request",
              method: request.method,
              url: request.url,
              headers: {},
              cookies: {},
              content: request.postData?.text || "",
              contentType: request.postData?.mimeType || "application/x-www-form-urlencoded"
            };
            request.headers?.forEach(({ name, value }) => {
              if (!/^(content-length|host)$/i.test(name)) block.headers[name] = value;
            });
            request.cookies?.forEach(({ name, value }) => {
              block.cookies[name] = value;
            });
            config.push(block);
          } else {
            config += `REQUEST ${request.method} \"${request.url}\" AutoRedirect=FALSE\n`;
            if (request.method === "POST" && request.postData?.text) {
              config += `  CONTENT \"${request.postData.text.replace(/\n/g, ' ')}\"\n`;
              config += `  CONTENTTYPE \"${request.postData.mimeType || 'application/x-www-form-urlencoded'}\"\n`;
            }
            request.headers?.forEach(({ name, value }) => {
              if (!/^(content-length|host)$/i.test(name)) config += `  HEADER \"${name}: ${value}\"\n`;
            });
            request.cookies?.forEach(({ name, value }) => {
              config += `  COOKIE \"${name}: ${value}\"\n`;
            });
            config += `\n`;
          }
        });

        preview.textContent += isJSON ? JSON.stringify(config, null, 2) : config;
        updateStatus("✅ HAR imported successfully.", "success");
      } catch (err) {
        updateStatus("❌ Failed to parse HAR.", "error");
        console.error(err);
      }
    };
    reader.readAsText(file);
  });

  saveBtn.addEventListener("click", () => {
    const content = preview.textContent.trim();
    if (!content) return updateStatus("⚠️ Nothing to save.", "warning");
    chrome.runtime.sendMessage({ action: "saveToSupabase", content, format: formatToggle.value }, (res) => {
      res?.success ? updateStatus("✅ Saved to Supabase.", "success") : updateStatus("❌ Save failed.", "error");
    });
  });

  startBtn?.addEventListener("click", () => {
    chrome.runtime.sendMessage({ action: "saveRequests" }, () => {
      updateStatus("🔴 Recording started.", "info");
      startBtn.disabled = true;
      stopBtn.disabled = false;
    });
  });

  stopBtn?.addEventListener("click", () => {
    chrome.runtime.sendMessage({ action: "generateConfig" }, () => {
      updateStatus("⚙️ Processing captured data...", "info");
      startBtn.disabled = false;
      stopBtn.disabled = true;
    });
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.action === "configGenerated") {
      preview.textContent += msg.config;
      updateStatus("✅ Config generated.", "success");
    }
  });

  const loadBtn = document.createElement("button");
  loadBtn.textContent = "📂 Load from Supabase";
  const configList = document.createElement("ul");
  configsTab?.append(loadBtn, configList);

  loadBtn.addEventListener("click", () => {
    chrome.runtime.sendMessage({ action: "loadConfigs" }, (res) => {
      configList.innerHTML = "";
      if (!res?.success || !res.data?.length) return updateStatus("⚠️ No configs found.", "warning");
      res.data.forEach(({ content, format, created_at }, i) => {
        const btn = document.createElement("button");
        btn.textContent = `${format.toUpperCase()} — ${new Date(created_at).toLocaleString()}`;
        btn.onclick = () => {
          preview.textContent = content;
          updateStatus(`✅ Loaded config ${i + 1}`, "success");
        };
        const li = document.createElement("li");
        li.style.margin = "4px 0";
        li.appendChild(btn);
        configList.appendChild(li);
      });
    });
  });

  document.querySelectorAll(".tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach((btn) => btn.classList.remove("active"));
      document.querySelectorAll(".tab-content").forEach((sec) => sec.classList.remove("active"));
      tab.classList.add("active");
      document.getElementById(tab.dataset.tab)?.classList.add("active");
    });
  });
});

function updateStatus(message, type) {
  const el = document.getElementById("statusMessage");
  if (!el) return;
  el.textContent = message;
  el.className = `status-message ${type}`;
  el.style.opacity = 1;
  setTimeout(() => (el.style.opacity = 0), 4000);
}