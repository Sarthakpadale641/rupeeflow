import { escapeHtml, formatINR, formatMonthLabel, todayDateStr } from "../format.js";
import { icon } from "../icons.js";
import { openExpenseModal, openIncomeModal, openSavingsModal } from "../components/modals.js";
import { renderTxItem } from "../components/txItem.js";
import { bindTxActions } from "./dashboard.js";

const filters = {
  search: "",
  type: "all",
  categoryId: "all",
  datePreset: "month",
  fromDate: "",
  toDate: "",
};

function applyFilters(allTx, selectedMonth) {
  const today = todayDateStr();
  const weekAgo = (() => {
    const d = new Date();
    d.setDate(d.getDate() - 6);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  })();

  return allTx.filter((tx) => {
    if (filters.type !== "all") {
      if (filters.type === "savings") {
        if (tx.type !== "savings_transfer" && tx.type !== "savings_withdrawal") return false;
      } else if (tx.type !== filters.type) {
        return false;
      }
    }

    if (filters.categoryId !== "all") {
      if (tx.type !== "expense" || tx.category_id !== filters.categoryId) return false;
    }

    const day = (tx.occurred_at || "").slice(0, 10);
    if (filters.datePreset === "month" && tx.month !== selectedMonth) return false;
    if (filters.datePreset === "today" && day !== today) return false;
    if (filters.datePreset === "week" && (day < weekAgo || day > today)) return false;
    if (filters.datePreset === "custom") {
      if (filters.fromDate && day < filters.fromDate) return false;
      if (filters.toDate && day > filters.toDate) return false;
    }

    if (filters.search.trim()) {
      const q = filters.search.trim().toLowerCase();
      const hay = `${tx.description} ${tx.notes || ""} ${tx.source || ""} ${tx.category_name || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }

    return true;
  });
}

export function renderTransactions(container, state) {
  const list = applyFilters(state.all_transactions || [], state.month);
  const totalIn = list
    .filter((t) => t.type === "income" || t.type === "savings_withdrawal")
    .reduce((s, t) => s + t.amount, 0);
  const totalOut = list
    .filter((t) => t.type === "expense" || t.type === "savings_transfer")
    .reduce((s, t) => s + t.amount, 0);

  container.innerHTML = `
    <div class="section-header">
      <div>
        <h1 class="section-title">All Transactions</h1>
        <p class="section-subtitle">Search, filter, edit, or delete income, expenses, and savings transfers</p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn btn-success btn-sm" id="tx-add-income">${icon("arrow-down-left", 15)} Add Money</button>
        <button class="btn btn-primary btn-sm" id="tx-add-expense">${icon("plus", 15)} Add Expense</button>
        <a class="btn btn-secondary btn-sm" href="/api/export/csv?month=${encodeURIComponent(state.month)}" download>${icon("download", 15)} CSV</a>
      </div>
    </div>

    <section class="card" style="display:flex;flex-direction:column;gap:12px;">
      <div class="filter-bar">
        <div class="search-wrap">
          <span class="search-icon">${icon("search", 16)}</span>
          <input class="input" id="tx-search" type="search" placeholder="Search description, category, source, or notes..." value="${escapeHtml(filters.search)}" />
        </div>

        <select class="select" id="tx-type-filter" style="width:auto;min-width:150px;">
          <option value="all" ${filters.type === "all" ? "selected" : ""}>All Types</option>
          <option value="expense" ${filters.type === "expense" ? "selected" : ""}>Expenses Only</option>
          <option value="income" ${filters.type === "income" ? "selected" : ""}>Income Only</option>
          <option value="savings" ${filters.type === "savings" ? "selected" : ""}>Savings Transfers</option>
        </select>

        <select class="select" id="tx-cat-filter" style="width:auto;min-width:165px;">
          <option value="all" ${filters.categoryId === "all" ? "selected" : ""}>All Categories</option>
          ${state.categories
            .map(
              (c) =>
                `<option value="${escapeHtml(c.id)}" ${filters.categoryId === c.id ? "selected" : ""}>${escapeHtml(c.name)}</option>`
            )
            .join("")}
        </select>
      </div>

      <div class="filter-bar" style="justify-content:space-between;">
        <div class="pill-group">
          <button class="pill-btn ${filters.datePreset === "month" ? "active" : ""}" data-preset="month">${escapeHtml(formatMonthLabel(state.month))}</button>
          <button class="pill-btn ${filters.datePreset === "today" ? "active" : ""}" data-preset="today">Today</button>
          <button class="pill-btn ${filters.datePreset === "week" ? "active" : ""}" data-preset="week">Last 7 Days</button>
          <button class="pill-btn ${filters.datePreset === "all" ? "active" : ""}" data-preset="all">All Time</button>
          <button class="pill-btn ${filters.datePreset === "custom" ? "active" : ""}" data-preset="custom">Custom Range</button>
        </div>

        <button class="btn btn-secondary btn-sm" id="tx-reset-filters">Clear Filters</button>
      </div>

      ${
        filters.datePreset === "custom"
          ? `<div class="field-row-2">
              <div class="field-group">
                <label class="field-label" for="tx-from-date">From Date</label>
                <input class="input" id="tx-from-date" type="date" value="${escapeHtml(filters.fromDate)}" />
              </div>
              <div class="field-group">
                <label class="field-label" for="tx-to-date">To Date</label>
                <input class="input" id="tx-to-date" type="date" value="${escapeHtml(filters.toDate)}" />
              </div>
            </div>`
          : ""
      }

      <div class="filter-bar" style="justify-content:space-between;padding-top:4px;border-top:1px solid var(--border-subtle);font-size:0.84rem;color:var(--text-secondary);">
        <span><strong>${list.length}</strong> matching transaction${list.length === 1 ? "" : "s"}</span>
        <div style="display:flex;gap:14px;">
          <span>Inflow: <strong class="num" style="color:var(--success)">+${formatINR(totalIn)}</strong></span>
          <span>Outflow: <strong class="num" style="color:var(--danger)">-${formatINR(totalOut)}</strong></span>
        </div>
      </div>
    </section>

    <section class="card">
      ${
        list.length === 0
          ? `<div class="empty-state">
              <div class="empty-state-icon">${icon("search", 22)}</div>
              <div>No transactions match your current filters.</div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;">
                <button class="btn btn-primary btn-sm" id="tx-empty-exp">${icon("plus", 15)} Add Expense</button>
                <button class="btn btn-savings btn-sm" id="tx-empty-sav">${icon("piggy-bank", 15)} Transfer Savings</button>
              </div>
            </div>`
          : `<div class="tx-list">${list.map((tx) => renderTxItem(tx)).join("")}</div>`
      }
    </section>
  `;

  container.querySelector("#tx-add-income")?.addEventListener("click", () => openIncomeModal());
  container.querySelector("#tx-add-expense")?.addEventListener("click", () => openExpenseModal());
  container.querySelector("#tx-empty-exp")?.addEventListener("click", () => openExpenseModal());
  container.querySelector("#tx-empty-sav")?.addEventListener("click", () => openSavingsModal({ mode: "savings_transfer" }));

  const searchEl = container.querySelector("#tx-search");
  searchEl?.addEventListener("input", (e) => {
    filters.search = e.target.value;
    const pos = e.target.selectionStart;
    renderTransactions(container, state);
    const nextEl = container.querySelector("#tx-search");
    if (nextEl) {
      nextEl.focus();
      nextEl.setSelectionRange(pos, pos);
    }
  });

  container.querySelector("#tx-type-filter")?.addEventListener("change", (e) => {
    filters.type = e.target.value;
    if (filters.type !== "all" && filters.type !== "expense") {
      filters.categoryId = "all";
    }
    renderTransactions(container, state);
  });

  container.querySelector("#tx-cat-filter")?.addEventListener("change", (e) => {
    filters.categoryId = e.target.value;
    renderTransactions(container, state);
  });

  container.querySelectorAll("[data-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      filters.datePreset = btn.dataset.preset;
      renderTransactions(container, state);
    });
  });

  container.querySelector("#tx-from-date")?.addEventListener("change", (e) => {
    filters.fromDate = e.target.value;
    renderTransactions(container, state);
  });
  container.querySelector("#tx-to-date")?.addEventListener("change", (e) => {
    filters.toDate = e.target.value;
    renderTransactions(container, state);
  });

  container.querySelector("#tx-reset-filters")?.addEventListener("click", () => {
    filters.search = "";
    filters.type = "all";
    filters.categoryId = "all";
    filters.datePreset = "month";
    filters.fromDate = "";
    filters.toDate = "";
    renderTransactions(container, state);
  });

  bindTxActions(container, list);
}
