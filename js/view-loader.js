const VIEW_TEMPLATES = {
  home: "views/home.html",
  attention: "views/attention.html",
  target: "views/target.html",
  transcript: "views/transcript.html",
};

const MODAL_TEMPLATES = [
  "views/modals/khs-modal.html",
  "views/modals/pro-modal.html",
  "views/modals/profile-modal.html",
];

const viewCache = new Map();

function refreshLucideIcons() {
  if (window.lucide && typeof window.lucide.createIcons === "function") {
    window.lucide.createIcons();
  }
}

async function fetchTemplateHtml(path) {
  if (viewCache.has(path)) {
    return viewCache.get(path);
  }

  const res = await fetch(path, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Gagal memuat template: ${path} (${res.status})`);
  }

  const html = await res.text();
  viewCache.set(path, html);
  return html;
}

async function loadViewTemplate(pageName) {
  const container = document.getElementById("viewContainer");
  if (!container) return;

  const targetKey = Object.prototype.hasOwnProperty.call(
    VIEW_TEMPLATES,
    pageName,
  )
    ? pageName
    : "home";
  const path = VIEW_TEMPLATES[targetKey];

  try {
    container.innerHTML = await fetchTemplateHtml(path);
  } catch (err) {
    console.warn(err.message);
    container.innerHTML = `
      <div class="bg-white rounded-3xl border border-emerald-950/10 p-6 text-center space-y-2">
        <p class="text-sm font-extrabold text-slate-900">Tampilan "${targetKey}" belum tersedia</p>
        <p class="text-xs text-slate-500">Pastikan file <code class="font-mono">${path}</code> sudah dibuat di folder <code class="font-mono">views/</code>.</p>
      </div>
    `;
  }

  refreshLucideIcons();
}

async function loadModalTemplates() {
  const container = document.getElementById("modalContainer");
  if (!container) return;

  const results = await Promise.allSettled(
    MODAL_TEMPLATES.map((path) => fetchTemplateHtml(path)),
  );

  const htmlList = [];
  results.forEach((result, idx) => {
    if (result.status === "fulfilled") {
      htmlList.push(result.value);
    } else {
      console.warn(
        `Modal dilewati (${MODAL_TEMPLATES[idx]}):`,
        result.reason?.message || result.reason,
      );
    }
  });

  container.innerHTML = htmlList.join("\n");
  refreshLucideIcons();
}
