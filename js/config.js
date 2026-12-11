const APP_BRAND = {
  name: "StudiKHS",
  domain: "studikhs.vercel.app",
  url: "https://studikhs.vercel.app",
};

const STORAGE_KEYS = {
  ACCESS_CODE: "studikhs_local_session",
  ACTIVE_PAGE: "studikhs_active_page",
  HIDE_GPA: "studikhs_hide_gpa",
  LOCAL_DATA: "studikhs_local_workspace_v1",
};

const GRADE_POINTS = {
  "A+": 4.0,
  A: 4.0,
  "A-": 3.7,
  "B+": 3.3,
  B: 3.0,
  "B-": 2.7,
  "C+": 2.3,
  C: 2.0,
  D: 1.0,
  E: 0.0,
};

const GRADE_ORDER = ["A+", "A", "A-", "B+", "B", "B-", "C+", "C", "D", "E"];

const GRADE_COLORS = {
  "A+": "#134E2E",
  A: "#166534",
  "A-": "#228B53",
  "B+": "#2E7D32",
  B: "#0284C7",
  "B-": "#0EA5E9",
  "C+": "#D97706",
  C: "#F59E0B",
  D: "#EA580C",
  E: "#DC2626",
};

const MOTIVATIONAL_QUOTES = [
  "Fokus satu semester dulu—data rapi bikin keputusan kuliah jauh lebih tenang.",
  "Cek mata kuliah bernilai tanggung lebih awal sebelum numpuk di akhir.",
  "Target IPK bukan sekadar angka, tapi peta jalan buat nyusun SKS semester depan.",
];

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function showToast(message, type = "info") {
  const container = document.getElementById("toastContainer");
  if (!container) return;

  const palette =
    type === "error"
      ? "bg-rose-600 text-white"
      : type === "success"
        ? "bg-emeraldDark text-white"
        : "bg-slate-900 text-white";

  const el = document.createElement("div");
  el.className = `px-4 py-3 rounded-2xl text-xs font-bold shadow-lg pointer-events-auto ${palette}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}