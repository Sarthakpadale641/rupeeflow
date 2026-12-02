const inrWholeFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

const inrDecimalFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatINR(value) {
  const num = Number(value || 0);
  if (Math.abs(num - Math.round(num)) < 0.005) {
    return inrWholeFormatter.format(Math.round(num));
  }
  return inrDecimalFormatter.format(num);
}

export function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function formatMonthLabel(monthStr) {
  if (!monthStr) return "";
  const [y, m] = monthStr.split("-").map(Number);
  const dt = new Date(y, m - 1, 1);
  return dt.toLocaleDateString("en-IN", { month: "long", year: "numeric" });
}

export function prevMonth(monthStr) {
  const [y, m] = monthStr.split("-").map(Number);
  if (m === 1) return `${y - 1}-12`;
  return `${y}-${String(m - 1).padStart(2, "0")}`;
}

export function nextMonth(monthStr) {
  const [y, m] = monthStr.split("-").map(Number);
  if (m === 12) return `${y + 1}-01`;
  return `${y}-${String(m + 1).padStart(2, "0")}`;
}

export function currentMonthStr() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export function todayDateStr() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate()
  ).padStart(2, "0")}`;
}

export function nowDateTimeLocal(preferredMonth = null) {
  const now = new Date();
  const curMonth = currentMonthStr();
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  if (preferredMonth && preferredMonth !== curMonth) {
    return `${preferredMonth}-01T${hh}:${mm}`;
  }
  const dd = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${dd}T${hh}:${mm}`;
}

export function formatDateTime(isoStr) {
  if (!isoStr) return "";
  const safe = isoStr.replace(" ", "T");
  const dt = new Date(safe);
  if (Number.isNaN(dt.getTime())) return isoStr;
  return dt.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

export function filterByPeriod(transactions, period) {
  if (!period || period === "monthly" || period === "all") return transactions;
  const today = todayDateStr();
  if (period === "daily") {
    return transactions.filter((t) => (t.occurred_at || "").slice(0, 10) === today);
  }
  if (period === "weekly") {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
    const startStr = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, "0")}-${String(
      start.getDate()
    ).padStart(2, "0")}`;
    return transactions.filter((t) => {
      const day = (t.occurred_at || "").slice(0, 10);
      return day >= startStr && day <= today;
    });
  }
  return transactions;
}

export function progressClass(percent) {
  if (percent >= 100) return "progress-danger";
  if (percent >= 75) return "progress-warn";
  return "progress-ok";
}

export function txTypeMeta(tx) {
  switch (tx.type) {
    case "income":
      return { label: tx.source || "Income", sign: "+", badge: "badge-success", icon: "arrow-down-left", color: "#059669" };
    case "savings_transfer":
      return { label: "To Savings", sign: "-", badge: "badge-savings", icon: "piggy-bank", color: "#7c3aed" };
    case "savings_withdrawal":
      return { label: "From Savings", sign: "+", badge: "badge-neutral", icon: "arrow-up-right", color: "#2563eb" };
    default:
      return {
        label: tx.category_name || "Expense",
        sign: "-",
        badge: "badge-danger",
        icon: tx.category_icon || "tag",
        color: tx.category_color || "#dc2626",
      };
  }
}
