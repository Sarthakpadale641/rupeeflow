import { currentMonthStr, formatINR, nowDateTimeLocal } from "./format.js";

const CACHE_KEY = "rupeeflow_state_cache_v1";

class Store {
  constructor() {
    this.state = null;
    this.selectedMonth = localStorage.getItem("rupeeflow_selected_month") || currentMonthStr();
    this.route = { view: "dashboard", categoryId: null };
    this.listeners = new Set();
    this.toasts = [];
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  notify() {
    for (const fn of this.listeners) fn(this);
  }

  toast(message, type = "info") {
    const id = Math.random().toString(36).slice(2);
    this.toasts.push({ id, message, type });
    this.renderToasts();
    setTimeout(() => {
      this.toasts = this.toasts.filter((t) => t.id !== id);
      this.renderToasts();
    }, 3600);
  }

  renderToasts() {
    const root = document.getElementById("toast-root");
    if (!root) return;
    root.innerHTML = this.toasts
      .map((t) => `<div class="toast ${t.type}">${this._escape(t.message)}</div>`)
      .join("");
  }

  _escape(s) {
    return String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  }

  navigate(view, categoryId = null) {
    this.route = { view, categoryId };
    window.scrollTo({ top: 0, behavior: "smooth" });
    this.notify();
  }

  async setMonth(month) {
    this.selectedMonth = month;
    localStorage.setItem("rupeeflow_selected_month", month);
    await this.refresh();
  }

  async refresh() {
    try {
      const res = await fetch(`/api/state?month=${encodeURIComponent(this.selectedMonth)}`);
      if (!res.ok) throw new Error("Failed to load budget state");
      const data = await res.json();
      this.state = data;
      this.applyTheme(data.settings?.theme || "light");
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(data));
      } catch {
        // ignore quota errors
      }
      this.notify();
      return data;
    } catch (err) {
      const cached = localStorage.getItem(CACHE_KEY);
      if (cached && !this.state) {
        this.state = JSON.parse(cached);
        this.toast("Running with cached local data (server unreachable).", "warning");
        this.notify();
        return this.state;
      }
      throw err;
    }
  }

  applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme === "dark" ? "dark" : "light");
  }

  async request(url, options = {}) {
    const res = await fetch(url, {
      headers: { "Content-Type": "application/json" },
      ...options,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.message || "Request failed");
      err.status = res.status;
      err.payload = data;
      throw err;
    }
    return data;
  }

  async createTransaction(payload) {
    const data = await this.request("/api/transactions", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    await this.refresh();
    return data.transaction;
  }

  async updateTransaction(id, payload) {
    const data = await this.request(`/api/transactions/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
    await this.refresh();
    return data.transaction;
  }

  async deleteTransaction(id) {
    await this.request(`/api/transactions/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    await this.refresh();
  }

  async createCategory(payload) {
    const data = await this.request("/api/categories", {
      method: "POST",
      body: JSON.stringify({ ...payload, month: this.selectedMonth }),
    });
    await this.refresh();
    return data.category;
  }

  async updateCategory(id, payload) {
    const data = await this.request(`/api/categories/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify({ ...payload, month: this.selectedMonth }),
    });
    await this.refresh();
    return data.category;
  }

  async deleteCategory(id, { reassignTo = null, deleteTransactions = false } = {}) {
    const params = new URLSearchParams();
    if (reassignTo) params.set("reassign_to", reassignTo);
    if (deleteTransactions) params.set("delete_transactions", "true");
    await this.request(`/api/categories/${encodeURIComponent(id)}?${params.toString()}`, {
      method: "DELETE",
    });
    if (this.route.view === "category" && this.route.categoryId === id) {
      this.route = { view: "dashboard", categoryId: null };
    }
    await this.refresh();
  }

  async createCategoryPreset(categoryId, payload) {
    const data = await this.request(`/api/categories/${encodeURIComponent(categoryId)}/presets`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    await this.refresh();
    return data.preset;
  }

  async deleteCategoryPreset(presetId) {
    await this.request(`/api/presets/${encodeURIComponent(presetId)}`, {
      method: "DELETE",
    });
    await this.refresh();
  }

  async quickPayPreset(category, preset) {
    await this.createTransaction({
      type: "expense",
      category_id: category.id,
      amount: preset.amount,
      description: category.name,
      occurred_at: nowDateTimeLocal(this.selectedMonth),
      notes: "",
      allow_duplicate: true,
    });
    const updatedCat = this.state?.categories?.find((c) => c.id === category.id);
    if (updatedCat?.over_budget) {
      this.toast(
        `Paid ${formatINR(preset.amount)} · Over budget by ${formatINR(Math.abs(updatedCat.remaining))}`,
        "warning"
      );
    } else {
      this.toast(
        `Paid ${formatINR(preset.amount)} · ${category.name} left: ${formatINR(updatedCat?.remaining ?? 0)}`,
        "success"
      );
    }
  }

  async setFixedPayAmount(category, amount) {
    for (const old of category.presets || []) {
      await this.request(`/api/presets/${encodeURIComponent(old.id)}`, { method: "DELETE" });
    }
    await this.request(`/api/categories/${encodeURIComponent(category.id)}/presets`, {
      method: "POST",
      body: JSON.stringify({ amount, label: category.name }),
    });
    await this.refresh();
  }

  async clearFixedPayAmount(category) {
    for (const old of category.presets || []) {
      await this.request(`/api/presets/${encodeURIComponent(old.id)}`, { method: "DELETE" });
    }
    await this.refresh();
  }

  async togglePinCategory(category) {
    const nextPinned = !category.is_pinned;
    await this.updateCategory(category.id, { is_pinned: nextPinned });
    this.toast(nextPinned ? `Pinned ${category.name} to top.` : `Unpinned ${category.name}.`, "info");
  }

  async resetCategorySpending(categoryId, mode = "all") {
    const data = await this.request(`/api/categories/${encodeURIComponent(categoryId)}/reset`, {
      method: "POST",
      body: JSON.stringify({ month: this.selectedMonth, mode }),
    });
    await this.refresh();
    return data.reset;
  }

  async quickSaveAmount(amount) {
    await this.createTransaction({
      type: "savings_transfer",
      source: "Quick Save",
      amount,
      description: `Quick Save ${formatINR(amount)}`,
      occurred_at: nowDateTimeLocal(this.selectedMonth),
      notes: "",
      allow_duplicate: true,
    });
    const sav = this.state?.summary;
    if (sav && sav.monthly_savings_remaining <= 0 && sav.savings_target > 0) {
      this.toast(`Saved ${formatINR(amount)}! Monthly savings goal reached!`, "success");
    } else {
      this.toast(
        `Saved ${formatINR(amount)}! ${formatINR(sav?.monthly_savings_remaining ?? 0)} left to hit goal.`,
        "success"
      );
    }
  }

  async updateSettings(payload) {
    const data = await this.request("/api/settings", {
      method: "PUT",
      body: JSON.stringify({ ...payload, month: this.selectedMonth }),
    });
    await this.refresh();
    return data.settings;
  }

  async toggleTheme() {
    const next = (this.state?.settings?.theme || "light") === "dark" ? "light" : "dark";
    this.applyTheme(next);
    await this.updateSettings({ theme: next });
  }

  async restoreBackup(backupData) {
    const data = await this.request("/api/restore", {
      method: "POST",
      body: JSON.stringify(backupData),
    });
    await this.refresh();
    return data.restored;
  }

  async loadDemoData() {
    await this.request("/api/demo/load", {
      method: "POST",
      body: JSON.stringify({ month: this.selectedMonth }),
    });
    await this.refresh();
  }

  async clearAllData() {
    await this.request("/api/demo/clear", {
      method: "POST",
      body: JSON.stringify({}),
    });
    await this.refresh();
  }
}

export const store = new Store();
