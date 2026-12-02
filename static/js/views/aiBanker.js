import { escapeHtml, formatMonthLabel } from "../format.js";
import { icon } from "../icons.js";
import { store } from "../store.js";

const chatState = {
  messages: [],
  ollama: null,
  selectedModel: "",
  digest: null,
  showDigest: false,
  sending: false,
  loadedMonth: null,
};

const QUICK_PROMPTS = [
  "Roast my spending",
  "Can I afford a ₹1,500 dinner?",
  "How is my savings target looking?",
  "Where am I leaking cash?",
];

async function ensureLoaded(container, state) {
  const needsDigest = !chatState.digest || chatState.loadedMonth !== state.month;
  const needsStatus = chatState.ollama === null;
  if (!needsDigest && !needsStatus) return;

  try {
    const [digestRes, statusRes] = await Promise.all([
      needsDigest ? store.getLlmDigest("") : Promise.resolve(chatState.digest),
      needsStatus ? store.getAiStatus() : Promise.resolve(chatState.ollama),
    ]);
    chatState.digest = digestRes;
    chatState.loadedMonth = state.month;
    chatState.ollama = statusRes;
    if (!chatState.selectedModel && statusRes?.default_model) {
      chatState.selectedModel = statusRes.default_model;
    }
    if (store.route.view === "ai") {
      renderAiBankerContent(container, state);
    }
  } catch {
    // Ignore transient load error
  }
}

function renderAiBankerContent(container, state) {
  const ollama = chatState.ollama;
  const digest = chatState.digest;
  const models = ollama?.models || [];
  const isOnline = Boolean(ollama?.available && models.length > 0);

  container.innerHTML = `
    <div class="section-header">
      <div>
        <h1 class="section-title">RupeeBot — Your Witty AI Banker</h1>
        <p class="section-subtitle">${escapeHtml(formatMonthLabel(state.month))} · Token-efficient local Ollama chat</p>
      </div>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
        ${
          ollama === null
            ? `<span class="badge badge-neutral">Checking Ollama…</span>`
            : isOnline
            ? `<span class="badge badge-success">Ollama Online</span>`
            : `<span class="badge badge-warn">Ollama Offline</span>`
        }
        ${
          models.length > 0
            ? `<select class="select" id="ai-model-select" style="width:auto;padding:6px 10px;font-size:0.82rem;">
                ${models
                  .map(
                    (m) =>
                      `<option value="${escapeHtml(m)}" ${m === chatState.selectedModel ? "selected" : ""}>${escapeHtml(m)}</option>`
                  )
                  .join("")}
              </select>`
            : ""
        }
        <button class="btn btn-secondary btn-sm" id="ai-refresh-status">Refresh</button>
      </div>
    </div>

    ${
      ollama && !isOnline
        ? `<div class="alert alert-warning">
            ${icon("bot", 20)}
            <div>
              <strong>Local Ollama not detected on port 11434.</strong><br/>
              Install Ollama, run <code>ollama pull qwen2.5:3b</code> (fast &amp; lightweight), then click <strong>Refresh</strong>.
              Meanwhile, you can copy or export your token-compressed digest below!
            </div>
          </div>`
        : ""
    }

    <section class="card ai-chat-card">
      <div class="ai-messages" id="ai-messages-list">
        ${
          chatState.messages.length === 0
            ? `<div class="ai-bubble assistant">
                Welcome to RupeeBot's counter! Ask me anything about your ${escapeHtml(formatMonthLabel(state.month))} budget—I'll tell you what your bank balance can actually survive (with a gentle roast if needed).
              </div>`
            : chatState.messages
                .map(
                  (m) => `
                  <div class="ai-bubble ${escapeHtml(m.role)}">
                    <div>${escapeHtml(m.content)}</div>
                    ${
                      m.meta
                        ? `<div class="ai-bubble-meta num">${escapeHtml(m.meta)}</div>`
                        : ""
                    }
                  </div>`
                )
                .join("")
        }
        ${
          chatState.sending
            ? `<div class="ai-bubble assistant" style="opacity:0.75;">Counting your rupees…</div>`
            : ""
        }
      </div>

      <div class="pill-group">
        ${QUICK_PROMPTS.map(
          (p) =>
            `<button type="button" class="pill-btn" data-ai-quick="${escapeHtml(p)}" ${chatState.sending ? "disabled" : ""}>${escapeHtml(p)}</button>`
        ).join("")}
      </div>

      <form id="ai-chat-form" class="ai-composer">
        <input class="input" id="ai-chat-input" type="text" placeholder="Ask RupeeBot about your spending, balance, or savings..." ${
          chatState.sending ? "disabled" : ""
        } required />
        <button type="submit" class="btn btn-primary" id="ai-send-btn" ${chatState.sending ? "disabled" : ""}>
          ${icon("send", 16)} Send
        </button>
      </form>
    </section>

    <section class="card">
      <div class="card-header" style="flex-wrap:wrap;">
        <div>
          <h2 class="card-title">Token-Efficient LLM Export (Step A)</h2>
          <p class="section-subtitle num">
            ${
              digest
                ? `Compact Digest: <strong>~${digest.estimated_tokens} tokens</strong> vs ${digest.raw_json_tokens} raw JSON tokens (<strong>${digest.saved_percent}% smaller</strong>)`
                : "Computing token digest…"
            }
          </p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-secondary btn-sm" id="ai-toggle-digest">
            ${chatState.showDigest ? "Hide Digest" : "Preview Digest"}
          </button>
          <button type="button" class="btn btn-secondary btn-sm" id="ai-copy-digest">
            ${icon("copy", 14)} Copy Prompt
          </button>
          <a class="btn btn-secondary btn-sm" href="/api/export/llm?month=${encodeURIComponent(state.month)}&download=1" download>
            ${icon("download", 14)} Export .txt
          </a>
        </div>
      </div>

      ${
        chatState.showDigest && digest
          ? `<pre class="ai-digest-pre">${escapeHtml(digest.system_prompt)}\n\nDATA:\n${escapeHtml(digest.context)}</pre>`
          : ""
      }
    </section>
  `;

  const msgList = container.querySelector("#ai-messages-list");
  if (msgList) msgList.scrollTop = msgList.scrollHeight;

  container.querySelector("#ai-model-select")?.addEventListener("change", (e) => {
    chatState.selectedModel = e.target.value;
  });

  container.querySelector("#ai-refresh-status")?.addEventListener("click", async () => {
    chatState.ollama = null;
    chatState.digest = null;
    renderAiBankerContent(container, state);
    await ensureLoaded(container, state);
  });

  container.querySelector("#ai-toggle-digest")?.addEventListener("click", () => {
    chatState.showDigest = !chatState.showDigest;
    renderAiBankerContent(container, state);
  });

  container.querySelector("#ai-copy-digest")?.addEventListener("click", async () => {
    if (!chatState.digest) return;
    const text = `${chatState.digest.system_prompt}\n\nDATA:\n${chatState.digest.context}`;
    try {
      await navigator.clipboard.writeText(text);
      store.toast(`Copied ~${chatState.digest.estimated_tokens} token digest.`, "success");
    } catch {
      store.toast("Could not access clipboard; use Export .txt instead.", "warning");
    }
  });

  const sendMessage = async (text) => {
    const clean = text.trim();
    if (!clean || chatState.sending) return;
    const priorHistory = chatState.messages.map((m) => ({ role: m.role, content: m.content }));
    chatState.messages.push({ role: "user", content: clean });
    chatState.sending = true;
    renderAiBankerContent(container, state);

    try {
      const res = await store.sendAiChat({
        message: clean,
        model: chatState.selectedModel,
        history: priorHistory,
      });
      chatState.messages.push({
        role: "assistant",
        content: res.reply,
        meta: `${res.model} · Prompt ${res.prompt_tokens} tok + Reply ${res.completion_tokens} tok · Saved ${res.saved_percent}% vs JSON`,
      });
    } catch (err) {
      chatState.messages.push({
        role: "assistant",
        content: `Bank counter notice: ${err.message}`,
      });
    } finally {
      chatState.sending = false;
      if (store.route.view === "ai") {
        renderAiBankerContent(container, state);
      }
    }
  };

  container.querySelectorAll("[data-ai-quick]").forEach((btn) => {
    btn.addEventListener("click", () => sendMessage(btn.dataset.aiQuick));
  });

  container.querySelector("#ai-chat-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const input = container.querySelector("#ai-chat-input");
    if (input) sendMessage(input.value);
  });
}

export function renderAiBanker(container, state) {
  renderAiBankerContent(container, state);
  ensureLoaded(container, state);
}
