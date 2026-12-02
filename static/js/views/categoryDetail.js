import { escapeHtml, filterByPeriod, formatINR, formatMonthLabel, progressClass } from "../format.js";
import { icon } from "../icons.js";
import { store } from "../store.js";
import { openCategoryModal, openExpenseModal, openPresetModal, openResetCategoryModal } from "../components/modals.js";
import { renderTxItem } from "../components/txItem.js";
import { bindTxActions } from "./dashboard.js";

let activePeriod = "monthly";
let catSearch = "";

export function renderCategoryDetail(container, state, categoryId) {
  const category = state.categories.find((c) => c.id === categoryId);
  if (!category) {
    store.navigate("dashboard");
    return;
  }

  const baseTx = state.month_transactions.filter(
    (t) => t.type === "expense" && t.category_id === categoryId
  );
  const periodFiltered = filterByPeriod(baseTx, activePeriod);
  const filtered = catSearch
    ? periodFiltered.filter(
        (t) =>
          t.description.toLowerCase().includes(catSearch.toLowerCase()) ||
          (t.notes || "").toLowerCase().includes(catSearch.toLowerCase())
      )
    : periodFiltered;

  const pctClamped = Math.min(100, Math.max(0, category.usage_percent));
  const filteredTotal = filtered.reduce((acc, t) => acc + t.amount, 0);

  container.innerHTML = `
    <div class="section-header">
      <div style="display:flex;align-items:center;gap:10px;">
        <button class="icon-btn" id="cat-back-btn" aria-label="Back to dashboard">
          ${icon("arrow-left", 18)}
        </button>
        <div class="cat-icon-box" style="background:${escapeHtml(category.color)}1c;color:${escapeHtml(category.color)}">
          ${icon(category.icon, 22)}
        </div>
        <div>
          <h1 class="section-title">${escapeHtml(category.name)}</h1>
          <p class="section-subtitle">${escapeHtml(formatMonthLabel(state.month))} · Category Ledger</p>
        </div>
      </div>

      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn btn-secondary btn-sm ${category.is_pinned ? "pinned" : ""}" id="cat-pin-btn" style="${category.is_pinned ? "border-color:var(--brand);color:var(--brand);background:var(--brand-soft);" : ""}">
          ${icon("pin", 15)} ${category.is_pinned ? "Pinned" : "Pin"}
        </button>
        <button class="btn btn-secondary btn-sm" id="cat-edit-budget-btn">
          ${icon("edit", 15)} Edit Budget
        </button>
        <button class="btn btn-primary btn-sm" id="cat-add-expense-btn">
          ${icon("plus", 15)} Add Expense
        </button>
      </div>
    </div>

    ${
      category.over_budget
        ? `<div class="alert alert-danger">
            ${icon("alert-triangle", 19)}
            <div>
              <strong>Budget Exceeded:</strong> You have spent <span class="num">${formatINR(category.spent)}</span> out of
              <span class="num">${formatINR(category.budget)}</span> (over by <strong class="num">${formatINR(Math.abs(category.remaining))}</strong>).
            </div>
          </div>`
        : ""
    }

    <section class="card">
      <div class="cat-stats-row" style="margin-bottom:12px;">
        <div>
          <div class="cat-stat-label">Allocated Budget</div>
          <div class="kpi-value num">${formatINR(category.budget)}</div>
        </div>
        <div>
          <div class="cat-stat-label">Spent</div>
          <div class="kpi-value num" style="color:var(--danger)">${formatINR(category.spent)}</div>
        </div>
        <div>
          <div class="cat-stat-label">Remaining</div>
          <div class="kpi-value num" style="color:${category.remaining < 0 ? "var(--danger)" : "var(--success)"}">
            ${formatINR(category.remaining)}
          </div>
        </div>
      </div>
      <div class="progress-track" style="height:10px;">
        <div class="progress-fill ${progressClass(category.usage_percent)}" style="width:${pctClamped}%"></div>
      </div>
      <div class="cat-footer" style="margin-top:8px;">
        <span>Budget Usage: <strong class="num">${category.usage_percent}%</strong></span>
        <span>${category.tx_count} expense${category.tx_count === 1 ? "" : "s"} this month</span>
      </div>
    </section>

    <section class="card" style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:12px 16px;">
      <span style="font-weight:600;font-size:0.9rem;">Fixed Pay</span>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
        ${
          category.presets && category.presets.length > 0
            ? `<button type="button" class="btn btn-primary btn-sm num" data-cat-quick-pay="${escapeHtml(category.presets[0].id)}">
                Pay ${formatINR(category.presets[0].amount)}
              </button>
              <button type="button" class="btn btn-secondary btn-sm" id="cat-add-preset-btn">
                ${icon("edit", 14)} Edit
              </button>`
            : `<button type="button" class="btn btn-secondary btn-sm" id="cat-add-preset-btn">
                ${icon("plus", 14)} Set Fixed ₹
              </button>`
        }
        ${
          category.spent > 0
            ? `<button type="button" class="btn btn-ghost-danger btn-sm" id="cat-reset-btn">
                ${icon("rotate-ccw", 14)} Reset
              </button>`
            : ""
        }
      </div>
    </section>

    <section class="card">
      <div class="card-header" style="flex-wrap:wrap;">
        <div>
          <h2 class="card-title">${escapeHtml(category.name)} Transactions</h2>
          <p class="section-subtitle">Showing ${filtered.length} item${filtered.length === 1 ? "" : "s"} · Total: <strong class="num">${formatINR(filteredTotal)}</strong></p>
        </div>
        <div class="pill-group" role="tablist" aria-label="Time period filter">
          <button class="pill-btn ${activePeriod === "daily" ? "active" : ""}" data-period="daily">Daily</button>
          <button class="pill-btn ${activePeriod === "weekly" ? "active" : ""}" data-period="weekly">Weekly</button>
          <button class="pill-btn ${activePeriod === "monthly" ? "active" : ""}" data-period="monthly">Monthly</button>
        </div>
      </div>

      <div class="filter-bar" style="margin-bottom:12px;">
        <div class="search-wrap">
          <span class="search-icon">${icon("search", 16)}</span>
          <input class="input" id="cat-tx-search" type="search" placeholder="Search ${escapeHtml(category.name)} transactions..." value="${escapeHtml(catSearch)}" />
        </div>
      </div>

      ${
        filtered.length === 0
          ? `<div class="empty-state">
              <div class="empty-state-icon">${icon(category.icon, 22)}</div>
              <div>No ${escapeHtml(category.name)} expenses found for this ${activePeriod} filter.</div>
              <button class="btn btn-primary btn-sm" id="cat-empty-add">${icon("plus", 15)} Add ${escapeHtml(category.name)} Expense</button>
            </div>`
          : `<div class="tx-list">${filtered.map((tx) => renderTxItem(tx, { showCategoryBadge: false })).join("")}</div>`
      }
    </section>
  `;

  container.querySelector("#cat-back-btn")?.addEventListener("click", () => store.navigate("dashboard"));
  container.querySelector("#cat-pin-btn")?.addEventListener("click", () => store.togglePinCategory(category));
  container.querySelector("#cat-edit-budget-btn")?.addEventListener("click", () => openCategoryModal({ category }));
  container.querySelector("#cat-add-expense-btn")?.addEventListener("click", () => openExpenseModal({ categoryId }));
  container.querySelector("#cat-empty-add")?.addEventListener("click", () => openExpenseModal({ categoryId }));
  container.querySelector("#cat-add-preset-btn")?.addEventListener("click", () => openPresetModal(category));
  container.querySelector("#cat-reset-btn")?.addEventListener("click", () => openResetCategoryModal(category));

  container.querySelectorAll("[data-cat-quick-pay]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const preset = (category.presets || []).find((p) => p.id === btn.dataset.catQuickPay);
      if (!preset) return;
      btn.disabled = true;
      try {
        await store.quickPayPreset(category, preset);
      } catch (err) {
        btn.disabled = false;
        store.toast(err.message, "danger");
      }
    });
  });

  container.querySelectorAll("[data-cat-del-preset]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await store.deleteCategoryPreset(btn.dataset.catDelPreset);
      store.toast("Fixed amount removed.", "info");
    });
  });

  container.querySelectorAll("[data-period]").forEach((btn) => {
    btn.addEventListener("click", () => {
      activePeriod = btn.dataset.period;
      renderCategoryDetail(container, state, categoryId);
    });
  });

  const searchInput = container.querySelector("#cat-tx-search");
  searchInput?.addEventListener("input", (e) => {
    catSearch = e.target.value;
    const pos = e.target.selectionStart;
    renderCategoryDetail(container, state, categoryId);
    const nextInput = container.querySelector("#cat-tx-search");
    if (nextInput) {
      nextInput.focus();
      nextInput.setSelectionRange(pos, pos);
    }
  });

  bindTxActions(container, filtered);
}
