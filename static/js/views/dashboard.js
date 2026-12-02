import { escapeHtml, formatINR, formatMonthLabel, progressClass } from "../format.js";
import { icon } from "../icons.js";
import { store } from "../store.js";
import {
  openCategoryModal,
  openDeleteTransactionModal,
  openEditTransactionModal,
  openExpenseModal,
  openIncomeModal,
  openPresetModal,
  openResetCategoryModal,
  openSavingsModal,
  openSettingsModal,
} from "../components/modals.js";
import { renderTxItem } from "../components/txItem.js";

export function renderDashboard(container, state) {
  const { summary, categories, recent_transactions: recent, month } = state;
  const budgetPctClamped = Math.min(100, Math.max(0, summary.budget_usage_percent || 0));
  const savPctClamped = Math.min(100, Math.max(0, summary.monthly_savings_progress || 0));

  const ringRadius = 34;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - savPctClamped / 100);

  const [mYear, mMon] = month.split("-").map(Number);
  const daysInMonth = new Date(mYear, mMon, 0).getDate();
  const todayObj = new Date();
  const daysLeft =
    month === state.current_month ? Math.max(1, daysInMonth - todayObj.getDate() + 1) : daysInMonth;
  const safeDailySpend = Math.max(0, summary.total_remaining_budget / daysLeft);

  let savHeadline = "Start your savings streak today";
  if (summary.savings_target > 0 && summary.monthly_savings_remaining <= 0) {
    savHeadline = "Goal crushed! Every extra rupee boosts your vault.";
  } else if (summary.monthly_savings_progress >= 75) {
    savHeadline = `Almost there—just ${formatINR(summary.monthly_savings_remaining)} left to hit your goal!`;
  } else if (summary.monthly_net_savings > 0) {
    savHeadline = `Saved ${formatINR(summary.monthly_net_savings)} of ${formatINR(summary.savings_target)} so far—keep going!`;
  } else if (summary.savings_target > 0) {
    savHeadline = `Goal: ${formatINR(summary.savings_target)} this month. Tap below to save in 1 click!`;
  }

  container.innerHTML = `
    <section class="hero-balance-card">
      <div class="hero-top">
        <div>
          <div class="hero-label">
            ${icon("wallet", 16)}
            <span>Total Available Balance</span>
          </div>
          <div class="hero-amount num">${formatINR(summary.available_balance)}</div>
          <div style="font-size:0.8rem;opacity:0.88;margin-top:4px;">
            As of ${escapeHtml(formatMonthLabel(month))}
            ${
              month !== state.current_month
                ? ` · Live balance: <strong class="num">${formatINR(summary.live_available_balance)}</strong>`
                : ""
            }
          </div>
        </div>
        <button class="hero-chip" id="hero-open-settings" title="Edit opening balance & targets">
          ${icon("settings", 14)}
          <span>Opening: <strong class="num">${formatINR(state.settings.opening_balance)}</strong></span>
        </button>
      </div>
      <div class="hero-actions">
        <button class="hero-action-btn primary-white" id="hero-add-expense">
          ${icon("plus", 16)} Add Expense
        </button>
        <button class="hero-action-btn" id="hero-add-income">
          ${icon("arrow-down-left", 16)} Add Money
        </button>
        <button class="hero-action-btn" id="hero-add-savings">
          ${icon("piggy-bank", 16)} Save Money
        </button>
      </div>
    </section>

    <section class="savings-spotlight" aria-label="Savings motivation">
      <div class="savings-spotlight-main">
        <div class="ring-wrap">
          <svg width="84" height="84" viewBox="0 0 84 84" aria-hidden="true">
            <circle cx="42" cy="42" r="${ringRadius}" fill="none" stroke="var(--bg-surface-2)" stroke-width="8"></circle>
            <circle
              cx="42"
              cy="42"
              r="${ringRadius}"
              fill="none"
              stroke="var(--savings)"
              stroke-width="8"
              stroke-linecap="round"
              stroke-dasharray="${ringCircumference.toFixed(2)}"
              stroke-dashoffset="${ringOffset.toFixed(2)}"
              transform="rotate(-90 42 42)"
            ></circle>
          </svg>
          <div class="ring-center">
            <div class="ring-pct num">${Math.round(summary.monthly_savings_progress || 0)}%</div>
            <div class="ring-lbl">Saved</div>
          </div>
        </div>

        <div class="spotlight-copy">
          <h2 class="spotlight-title">
            <span style="color:var(--savings)">${icon("piggy-bank", 18)}</span>
            <span>${escapeHtml(formatMonthLabel(month))} Savings Challenge</span>
          </h2>
          <p class="spotlight-msg">${escapeHtml(savHeadline)}</p>
        </div>

        <button class="btn btn-savings btn-sm" id="spot-open-savings">Open Vault</button>
      </div>

      <div class="quick-save-strip">
        <div class="quick-save-chips">
          <span style="font-size:0.78rem;font-weight:600;color:var(--text-muted);">1-Tap Save:</span>
          <button type="button" class="quick-save-chip num" data-quick-save="100">+ ₹100</button>
          <button type="button" class="quick-save-chip num" data-quick-save="250">+ ₹250</button>
          <button type="button" class="quick-save-chip num" data-quick-save="500">+ ₹500</button>
        </div>
        <div class="safe-spend-pill num">
          Safe daily spend: <strong>${formatINR(safeDailySpend)}</strong>/day
        </div>
      </div>
    </section>

    <section class="kpi-grid" aria-label="Monthly Financial Summary">
      <div class="kpi-card">
        <div class="kpi-head">
          <span>Monthly Income</span>
          <span class="kpi-icon-dot" style="background:var(--success-soft);color:var(--success)">${icon("arrow-down-left", 15)}</span>
        </div>
        <div class="kpi-value num" style="color:var(--success)">${formatINR(summary.monthly_income)}</div>
        <div class="kpi-meta">Money received in ${escapeHtml(formatMonthLabel(month).split(" ")[0])}</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-head">
          <span>Total Spent</span>
          <span class="kpi-icon-dot" style="background:var(--danger-soft);color:var(--danger)">${icon("trending-up", 15)}</span>
        </div>
        <div class="kpi-value num" style="color:var(--danger)">${formatINR(summary.monthly_spent)}</div>
        <div class="kpi-meta">Of <span class="num">${formatINR(summary.total_allocated_budget)}</span> allocated</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-head">
          <span>Remaining Budget</span>
          <span class="kpi-icon-dot" style="background:var(--brand-soft);color:var(--brand)">${icon("wallet", 15)}</span>
        </div>
        <div class="kpi-value num" style="color:${summary.total_remaining_budget < 0 ? "var(--danger)" : "var(--text-primary)"}">
          ${formatINR(summary.total_remaining_budget)}
        </div>
        <div class="kpi-meta">${summary.total_remaining_budget < 0 ? "Over total budget" : "Left across categories"}</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-head">
          <span>Budget Used</span>
          <span class="badge ${summary.budget_usage_percent >= 100 ? "badge-danger" : summary.budget_usage_percent >= 75 ? "badge-warn" : "badge-success"} num">
            ${summary.budget_usage_percent}%
          </span>
        </div>
        <div class="kpi-value num">${summary.budget_usage_percent}%</div>
        <div class="progress-track">
          <div class="progress-fill ${progressClass(summary.budget_usage_percent)}" style="width:${budgetPctClamped}%"></div>
        </div>
      </div>

      <div class="kpi-card" style="cursor:pointer" id="kpi-total-savings">
        <div class="kpi-head">
          <span>Total Savings</span>
          <span class="kpi-icon-dot" style="background:var(--savings-soft);color:var(--savings)">${icon("piggy-bank", 15)}</span>
        </div>
        <div class="kpi-value num" style="color:var(--savings)">${formatINR(summary.total_savings)}</div>
        <div class="kpi-meta">This month: <span class="num">${formatINR(summary.monthly_net_savings)}</span></div>
      </div>

      <div class="kpi-card" style="cursor:pointer" id="kpi-savings-target">
        <div class="kpi-head">
          <span>Savings Target</span>
          <span class="badge badge-savings num">${summary.monthly_savings_progress}%</span>
        </div>
        <div class="kpi-value num">${formatINR(summary.savings_target)}</div>
        <div class="progress-track">
          <div class="progress-fill progress-savings" style="width:${savPctClamped}%"></div>
        </div>
      </div>
    </section>

    <section>
      <div class="section-header" style="margin-bottom:12px;">
        <div>
          <h2 class="section-title">Expense Categories</h2>
          <p class="section-subtitle">Tap any category to view history or record an expense</p>
        </div>
        <button class="btn btn-secondary btn-sm" id="dash-add-category">
          ${icon("plus", 15)} New Category
        </button>
      </div>

      <div class="category-grid">
        ${categories
          .map((cat) => {
            const pctClamped = Math.min(100, Math.max(0, cat.usage_percent));
            const remColor = cat.remaining < 0 ? "var(--danger)" : "var(--success)";
            return `
              <div class="category-card ${cat.over_budget ? "is-over" : ""} ${cat.is_pinned ? "is-pinned" : ""}" data-cat-id="${escapeHtml(cat.id)}" role="button" tabindex="0">
                <div class="category-card-top">
                  <div class="category-identity">
                    <div class="cat-icon-box" style="background:${escapeHtml(cat.color)}1c;color:${escapeHtml(cat.color)}">
                      ${icon(cat.icon, 20)}
                    </div>
                    <div style="min-width:0;">
                      <div class="cat-name">${escapeHtml(cat.name)}</div>
                      <div class="cat-tx-count">${cat.tx_count} transaction${cat.tx_count === 1 ? "" : "s"}${cat.is_pinned ? " · Pinned" : ""}</div>
                    </div>
                  </div>
                  <div style="display:flex;align-items:center;gap:6px;">
                    <button class="cat-edit-mini ${cat.is_pinned ? "pinned" : ""}" data-action="pin-cat" data-id="${escapeHtml(cat.id)}" title="${cat.is_pinned ? "Unpin category" : "Pin category to top"}" aria-label="${cat.is_pinned ? "Unpin" : "Pin"} ${escapeHtml(cat.name)}">
                      ${icon("pin", 14)}
                    </button>
                    <button class="cat-edit-mini" data-action="edit-cat" data-id="${escapeHtml(cat.id)}" title="Edit category or budget" aria-label="Edit ${escapeHtml(cat.name)} budget">
                      ${icon("edit", 14)}
                    </button>
                  </div>
                </div>

                <div class="cat-stats-row">
                  <div>
                    <div class="cat-stat-label">Budget</div>
                    <div class="cat-stat-val num">${formatINR(cat.budget)}</div>
                  </div>
                  <div>
                    <div class="cat-stat-label">Spent</div>
                    <div class="cat-stat-val num">${formatINR(cat.spent)}</div>
                  </div>
                  <div>
                    <div class="cat-stat-label">Remaining</div>
                    <div class="cat-stat-val num" style="color:${remColor}">${formatINR(cat.remaining)}</div>
                  </div>
                </div>

                <div class="progress-track">
                  <div class="progress-fill ${progressClass(cat.usage_percent)}" style="width:${pctClamped}%"></div>
                </div>

                <div class="cat-footer">
                  <span>Budget usage: <strong class="num">${cat.usage_percent}%</strong></span>
                  ${
                    cat.over_budget
                      ? `<span class="badge badge-danger">${icon("alert-triangle", 12)} Over by ${formatINR(Math.abs(cat.remaining))}</span>`
                      : cat.usage_percent >= 80
                      ? `<span class="badge badge-warn">Near limit</span>`
                      : `<span class="badge badge-success">On track</span>`
                  }
                </div>

                ${
                  (cat.presets && cat.presets.length > 0) || ["cat_metro", "cat_bus", "cat_rickshaw"].includes(cat.id) || cat.spent > 0
                    ? `<div class="quick-pay-row">
                        ${
                          cat.presets && cat.presets.length > 0
                            ? `<button type="button" class="quick-pay-btn num" data-action="quick-pay" data-cat-id="${escapeHtml(cat.id)}" data-preset-id="${escapeHtml(cat.presets[0].id)}">
                                Pay ${formatINR(cat.presets[0].amount)}
                              </button>
                              <button type="button" class="quick-pay-setup-btn" data-action="manage-presets" data-cat-id="${escapeHtml(cat.id)}" title="Edit fixed amount" aria-label="Edit fixed amount">
                                ${icon("edit", 12)}
                              </button>`
                            : ["cat_metro", "cat_bus", "cat_rickshaw"].includes(cat.id)
                            ? `<button type="button" class="quick-pay-setup-btn" data-action="manage-presets" data-cat-id="${escapeHtml(cat.id)}">
                                ${icon("plus", 12)} Set Fixed ₹
                              </button>`
                            : ""
                        }
                        ${
                          cat.spent > 0
                            ? `<button type="button" class="quick-pay-reset-btn" data-action="reset-cat" data-cat-id="${escapeHtml(cat.id)}" title="Undo or reset spending">
                                ${icon("rotate-ccw", 12)} Reset
                              </button>`
                            : ""
                        }
                      </div>`
                    : ""
                }
              </div>
            `;
          })
          .join("")}

        <button class="category-card add-category-card" id="grid-add-category" type="button">
          ${icon("plus", 24)}
          <span>Add Expense Category</span>
        </button>
      </div>
    </section>

    <section class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Recent Transactions</h2>
          <p class="section-subtitle">Latest activity in ${escapeHtml(formatMonthLabel(month))}</p>
        </div>
        <button class="btn btn-secondary btn-sm" id="dash-view-all-tx">View All</button>
      </div>

      ${
        recent.length === 0
          ? `<div class="empty-state">
              <div class="empty-state-icon">${icon("list", 22)}</div>
              <div>No transactions recorded in ${escapeHtml(formatMonthLabel(month))} yet.</div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;">
                <button class="btn btn-primary btn-sm" id="empty-add-expense">${icon("plus", 15)} Add Expense</button>
                <button class="btn btn-success btn-sm" id="empty-add-income">${icon("arrow-down-left", 15)} Add Money</button>
              </div>
            </div>`
          : `<div class="tx-list">${recent.map((tx) => renderTxItem(tx)).join("")}</div>`
      }
    </section>
  `;

  container.querySelector("#hero-open-settings")?.addEventListener("click", openSettingsModal);
  container.querySelector("#hero-add-expense")?.addEventListener("click", () => openExpenseModal());
  container.querySelector("#hero-add-income")?.addEventListener("click", () => openIncomeModal());
  container.querySelector("#hero-add-savings")?.addEventListener("click", () => openSavingsModal({ mode: "savings_transfer" }));
  container.querySelector("#spot-open-savings")?.addEventListener("click", () => store.navigate("savings"));
  container.querySelectorAll("[data-quick-save]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const amt = Number(btn.dataset.quickSave);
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
  container.querySelector("#kpi-total-savings")?.addEventListener("click", () => store.navigate("savings"));
  container.querySelector("#kpi-savings-target")?.addEventListener("click", () => store.navigate("savings"));
  container.querySelector("#dash-add-category")?.addEventListener("click", () => openCategoryModal());
  container.querySelector("#grid-add-category")?.addEventListener("click", () => openCategoryModal());
  container.querySelector("#dash-view-all-tx")?.addEventListener("click", () => store.navigate("transactions"));
  container.querySelector("#empty-add-expense")?.addEventListener("click", () => openExpenseModal());
  container.querySelector("#empty-add-income")?.addEventListener("click", () => openIncomeModal());

  container.querySelectorAll(".category-card[data-cat-id]").forEach((card) => {
    const cid = card.dataset.catId;
    card.addEventListener("click", (e) => {
      if (e.target.closest("[data-action='edit-cat'], [data-action='pin-cat'], [data-action='quick-pay'], [data-action='manage-presets'], [data-action='reset-cat']")) return;
      store.navigate("category", cid);
    });
    card.addEventListener("keydown", (e) => {
      if (e.target !== card) return;
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        store.navigate("category", cid);
      }
    });
  });

  container.querySelectorAll("[data-action='pin-cat']").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const cat = categories.find((c) => c.id === btn.dataset.id);
      if (cat) await store.togglePinCategory(cat);
    });
  });

  container.querySelectorAll("[data-action='edit-cat']").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const cat = categories.find((c) => c.id === btn.dataset.id);
      if (cat) openCategoryModal({ category: cat });
    });
  });

  container.querySelectorAll("[data-action='reset-cat']").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const cat = categories.find((c) => c.id === btn.dataset.catId);
      if (cat) openResetCategoryModal(cat);
    });
  });

  container.querySelectorAll("[data-action='manage-presets']").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const cat = categories.find((c) => c.id === btn.dataset.catId);
      if (cat) openPresetModal(cat);
    });
  });

  container.querySelectorAll("[data-action='quick-pay']").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const cat = categories.find((c) => c.id === btn.dataset.catId);
      const preset = cat?.presets?.find((p) => p.id === btn.dataset.presetId);
      if (!cat || !preset) return;
      btn.disabled = true;
      try {
        await store.quickPayPreset(cat, preset);
      } catch (err) {
        btn.disabled = false;
        store.toast(err.message, "danger");
      }
    });
  });

  bindTxActions(container, recent);
}

export function bindTxActions(container, txList) {
  container.querySelectorAll("[data-action='edit-tx']").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tx = txList.find((t) => t.id === btn.dataset.id);
      if (tx) openEditTransactionModal(tx);
    });
  });
  container.querySelectorAll("[data-action='delete-tx']").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tx = txList.find((t) => t.id === btn.dataset.id);
      if (tx) openDeleteTransactionModal(tx);
    });
  });
}
