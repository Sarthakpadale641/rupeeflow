import { escapeHtml, formatINR, formatMonthLabel } from "../format.js";
import { icon } from "../icons.js";
import { store } from "../store.js";
import { openSavingsModal } from "../components/modals.js";
import { renderTxItem } from "../components/txItem.js";
import { bindTxActions } from "./dashboard.js";

export function renderSavings(container, state) {
  const { summary, month, all_transactions: allTx } = state;
  const savingsTx = (allTx || []).filter(
    (t) => t.type === "savings_transfer" || t.type === "savings_withdrawal"
  );
  const monthSavingsTx = savingsTx.filter((t) => t.month === month);
  const pctClamped = Math.min(100, Math.max(0, summary.monthly_savings_progress || 0));

  const milestones = [
    {
      title: "First ₹1,000 Saved",
      sub: "Build the habit",
      unlocked: summary.all_time_savings >= 1000,
    },
    {
      title: "50% Monthly Goal",
      sub: "Halfway there",
      unlocked: summary.savings_target > 0 && summary.monthly_savings_progress >= 50,
    },
    {
      title: "100% Goal Crushed",
      sub: "Monthly target hit",
      unlocked: summary.savings_target > 0 && summary.monthly_savings_progress >= 100,
    },
    {
      title: "₹10,000 Vault",
      sub: "Strong safety cushion",
      unlocked: summary.all_time_savings >= 10000,
    },
  ];

  container.innerHTML = `
    <div class="section-header">
      <div>
        <h1 class="section-title">Savings Vault</h1>
        <p class="section-subtitle">Tracked separately from spendable balance · Transfers are never counted as expenses</p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn btn-savings btn-sm" id="sav-btn-transfer">${icon("plus", 15)} Transfer to Savings</button>
        <button class="btn btn-secondary btn-sm" id="sav-btn-withdraw">${icon("arrow-up-right", 15)} Withdraw</button>
      </div>
    </div>

    <section class="hero-balance-card" style="background:var(--savings-gradient);">
      <div class="hero-top">
        <div>
          <div class="hero-label">
            ${icon("piggy-bank", 16)}
            <span>Total Accumulated Savings</span>
          </div>
          <div class="hero-amount num">${formatINR(summary.total_savings)}</div>
          <div style="font-size:0.82rem;opacity:0.9;margin-top:4px;">
            As of ${escapeHtml(formatMonthLabel(month))} · All-time savings: <strong class="num">${formatINR(summary.all_time_savings)}</strong>
          </div>
        </div>
        <div class="hero-chip">
          Opening Savings: <strong class="num">${formatINR(state.settings.opening_savings)}</strong>
        </div>
      </div>

      <div class="hero-actions" style="grid-template-columns:repeat(2, minmax(0, 1fr));">
        <button class="hero-action-btn primary-white" style="color:#5b21b6;" id="sav-hero-transfer">
          ${icon("piggy-bank", 16)} Transfer to Savings
        </button>
        <button class="hero-action-btn" id="sav-hero-withdraw">
          ${icon("arrow-up-right", 16)} Withdraw from Savings
        </button>
      </div>
    </section>

    <section class="card">
      <div class="card-header" style="flex-wrap:wrap;">
        <div>
          <h2 class="card-title">${escapeHtml(formatMonthLabel(month))} Savings Goal</h2>
          <p class="section-subtitle">Set your monthly savings target and track progress</p>
        </div>
        <form id="sav-target-form" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <input class="input num" id="sav-target-input" type="number" min="0" step="100" value="${summary.savings_target}" style="width:140px;" aria-label="Monthly savings target" />
          <button type="submit" class="btn btn-primary btn-sm">Update Target</button>
        </form>
      </div>

      <div class="cat-stats-row" style="margin-bottom:12px;">
        <div>
          <div class="cat-stat-label">Monthly Target</div>
          <div class="kpi-value num">${formatINR(summary.savings_target)}</div>
        </div>
        <div>
          <div class="cat-stat-label">Already Saved (${escapeHtml(formatMonthLabel(month).split(" ")[0])})</div>
          <div class="kpi-value num" style="color:var(--savings)">${formatINR(summary.monthly_net_savings)}</div>
        </div>
        <div>
          <div class="cat-stat-label">Remaining Target</div>
          <div class="kpi-value num" style="color:${summary.monthly_savings_remaining === 0 ? "var(--success)" : "var(--text-primary)"}">
            ${formatINR(summary.monthly_savings_remaining)}
          </div>
        </div>
      </div>

      <div class="progress-track" style="height:10px;">
        <div class="progress-fill progress-savings" style="width:${pctClamped}%"></div>
      </div>
      <div class="cat-footer" style="margin-top:8px;">
        <span>Monthly Progress: <strong class="num">${summary.monthly_savings_progress}%</strong></span>
        <span>Transfers: <strong class="num">${formatINR(summary.monthly_savings_transfers)}</strong> · Withdrawals: <strong class="num">${formatINR(summary.monthly_savings_withdrawals)}</strong></span>
      </div>

      <div class="quick-save-strip" style="margin-top:12px;">
        <div class="quick-save-chips">
          <span style="font-size:0.78rem;font-weight:600;color:var(--text-muted);">Quick Save Now:</span>
          <button type="button" class="quick-save-chip num" data-sav-quick="100">+ ₹100</button>
          <button type="button" class="quick-save-chip num" data-sav-quick="250">+ ₹250</button>
          <button type="button" class="quick-save-chip num" data-sav-quick="500">+ ₹500</button>
          <button type="button" class="quick-save-chip num" data-sav-quick="1000">+ ₹1,000</button>
        </div>
      </div>
    </section>

    <section class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Savings Milestones</h2>
          <p class="section-subtitle">Unlock badges as your savings grow</p>
        </div>
      </div>
      <div class="milestone-grid">
        ${milestones
          .map(
            (m) => `
            <div class="milestone-card ${m.unlocked ? "unlocked" : ""}">
              <div class="milestone-dot">${icon(m.unlocked ? "sparkles" : "piggy-bank", 17)}</div>
              <div>
                <div style="font-weight:700;font-size:0.84rem;">${escapeHtml(m.title)}</div>
                <div style="font-size:0.74rem;color:var(--text-muted);">${m.unlocked ? "Unlocked" : escapeHtml(m.sub)}</div>
              </div>
            </div>`
          )
          .join("")}
      </div>
    </section>

    <section class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Savings Transaction History</h2>
          <p class="section-subtitle">${monthSavingsTx.length} this month · ${savingsTx.length} total</p>
        </div>
      </div>

      ${
        savingsTx.length === 0
          ? `<div class="empty-state">
              <div class="empty-state-icon">${icon("piggy-bank", 22)}</div>
              <div>No savings transfers or withdrawals yet.</div>
              <button class="btn btn-savings btn-sm" id="sav-empty-btn">${icon("plus", 15)} Make First Savings Transfer</button>
            </div>`
          : `<div class="tx-list">${savingsTx.map((tx) => renderTxItem(tx)).join("")}</div>`
      }
    </section>
  `;

  container.querySelector("#sav-btn-transfer")?.addEventListener("click", () => openSavingsModal({ mode: "savings_transfer" }));
  container.querySelector("#sav-hero-transfer")?.addEventListener("click", () => openSavingsModal({ mode: "savings_transfer" }));
  container.querySelector("#sav-empty-btn")?.addEventListener("click", () => openSavingsModal({ mode: "savings_transfer" }));
  container.querySelector("#sav-btn-withdraw")?.addEventListener("click", () => openSavingsModal({ mode: "savings_withdrawal" }));
  container.querySelector("#sav-hero-withdraw")?.addEventListener("click", () => openSavingsModal({ mode: "savings_withdrawal" }));
  container.querySelectorAll("[data-sav-quick]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const amt = Number(btn.dataset.savQuick);
      if (!amt) return;
      btn.disabled = true;
      try {
        await store.quickSaveAmount(amt);
      } catch (err) {
        btn.disabled = false;
        store.toast(err.message, "danger");
      }
    });
  });

  container.querySelector("#sav-target-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const targetVal = Number(container.querySelector("#sav-target-input").value);
    if (Number.isNaN(targetVal) || targetVal < 0) {
      store.toast("Please enter a valid non-negative savings target.", "danger");
      return;
    }
    await store.updateSettings({ savings_target: targetVal, apply_default: true });
    store.toast("Monthly savings target updated.", "success");
  });

  bindTxActions(container, savingsTx);
}
