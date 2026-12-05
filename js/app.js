function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function showToast(msg) {
  const box = document.getElementById("toastContainer");
  const el = document.createElement("div");
  el.className =
    "toast-pop bg-emeraldDark text-white text-xs font-semibold px-4 py-2.5 rounded-2xl shadow-lg pointer-events-auto";
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

function refreshIcons() {
  if (window.lucide && typeof window.lucide.createIcons === "function") {
    window.lucide.createIcons();
  }
}

function switchPage(page) {
  const pages = ["home", "attention", "target", "transcript"];
  const validPage = pages.includes(page) ? page : "home";
  state.activePage = validPage;
  saveLocalCache();

  pages.forEach((p) => {
    const sec = document.getElementById(`page-${p}`);
    if (sec) sec.classList.toggle("hidden", p !== validPage);
  });

  document.querySelectorAll(".nav-btn").forEach((btn) => {
    const active = btn.dataset.nav === validPage;
    const isSidebar = Boolean(btn.closest("aside"));
    btn.classList.toggle("bg-emeraldDark", active && isSidebar);
    btn.classList.toggle("text-white", active && isSidebar);
    btn.classList.toggle("bg-sageSoft", active && !isSidebar);
    btn.classList.toggle("text-emeraldDark", active && !isSidebar);
    btn.classList.toggle("text-slate-600", !active);
  });

  renderAll();
}

function toggleGpaVisibility() {
  state.gpaHidden = !state.gpaHidden;
  saveLocalCache();
  renderAll();
}

function openProfileModal() {
  document.getElementById("inpStudentName").value = state.studentName;
  document.getElementById("inpTargetSks").value =
    state.totalGraduationSks || 144;
  document.getElementById("syncCodeDisplay").value = state.deviceToken;
  document.getElementById("profileModal").classList.remove("hidden");
  refreshIcons();
}

function closeProfileModal() {
  document.getElementById("profileModal").classList.add("hidden");
}

async function saveProfileSettings() {
  const nextName = document.getElementById("inpStudentName").value.trim();
  const nextTarget = Number(document.getElementById("inpTargetSks").value);
  if (!nextName) {
    showToast("Nama mahasiswa tidak boleh kosong.");
    return;
  }
  if (!nextTarget || nextTarget < 40 || nextTarget > 200) {
    showToast("Target SKS harus antara 40 hingga 200.");
    return;
  }
  state.studentName = nextName;
  state.totalGraduationSks = nextTarget;
  closeProfileModal();
  renderAll();
  await cloudUpdateStudentProfile({
    student_name: nextName,
    total_graduation_sks: nextTarget,
  });
  showToast("Profil & target SKS tersimpan.");
}

function copySyncCode() {
  navigator.clipboard?.writeText(state.deviceToken);
  showToast("Kode sinkronisasi disalin.");
}

async function switchDeviceToken() {
  const code = document
    .getElementById("inpSwitchSyncCode")
    .value.trim()
    .toUpperCase();
  if (!code) {
    showToast("Masukkan kode sinkronisasi terlebih dahulu.");
    return;
  }
  localStorage.setItem(DEVICE_TOKEN_KEY, code);
  state.deviceToken = code;
  state.courses = [];
  state.reflections = {};
  closeProfileModal();
  showToast("Memuat data dari cloud...");
  await initCloudSync();
  renderAll();
}

function rotateQuote() {
  state.quoteIdx = (state.quoteIdx + 1) % QUOTES.length;
  saveLocalCache();
  document.getElementById("quoteText").textContent = QUOTES[state.quoteIdx];
}

function renderPlanUI() {
  const isPro = Boolean(state.proSim);
  document.getElementById("topPlanPill").textContent = isPro ? "Pro" : "Gratis";
  document.getElementById("topPlanPill").className =
    `px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
      isPro ? "bg-emerald-100 text-emerald-900" : "bg-amber-100 text-amber-900"
    }`;
  document.getElementById("topProBtnText").textContent = isPro
    ? "Pro Aktif"
    : "Pro";
  document.getElementById("sidePlanBadge").textContent = isPro
    ? "Pro (Lunas)"
    : "Gratis";
  document.getElementById("sidePlanDesc").textContent = isPro
    ? `Simulasi aktif: ${state.proSim}`
    : "Tersinkronisasi otomatis ke cloud. Buka Pro untuk ekspor & sinkronisasi multi-perangkat.";
  document.getElementById("sideProBtnLabel").textContent = isPro
    ? "Kelola Simulasi Pro"
    : "Buka Pro (Bayar Lunas)";
  document.getElementById("proActiveBox").classList.toggle("hidden", !isPro);
  if (isPro) {
    document.getElementById("proStatusLabel").textContent =
      `Aktif: ${state.proSim}`;
  }
}

function openProModal() {
  renderPlanUI();
  document.getElementById("proModal").classList.remove("hidden");
  refreshIcons();
}

function closeProModal() {
  document.getElementById("proModal").classList.add("hidden");
}

async function activateProSim(pkgName) {
  state.proSim = pkgName;
  renderPlanUI();
  closeProModal();
  await cloudUpdateStudentProfile({ pro_sim: pkgName });
  showToast(`Simulasi ${pkgName} aktif.`);
}

async function deactivateProSim() {
  state.proSim = null;
  renderPlanUI();
  await cloudUpdateStudentProfile({ pro_sim: null });
  showToast("Simulasi Pro direset ke Gratis.");
}

function renderAll() {
  const m = computeMetrics();
  ensureRetakeSelections(m.attention);

  const latestSem = m.semSeries[m.semSeries.length - 1];
  const activeSemNum = latestSem ? latestSem.sem : 1;
  const targetSks = Number(state.totalGraduationSks) || 144;

  document.getElementById("greetingHeading").textContent =
    `Halo, ${state.studentName}!`;
  document.getElementById("sideStudentName").textContent = state.studentName;
  document.getElementById("topSemBadge").textContent = `Sem. ${activeSemNum}`;
  document.getElementById("sideSemBadge").textContent = `Sem. ${activeSemNum}`;
  document.getElementById("sideAlertCount").textContent = m.attention.length;
  document.getElementById("attentionCountBadge").textContent =
    `${m.attention.length} Matkul`;
  document.getElementById("quoteText").textContent = QUOTES[state.quoteIdx];
  document.getElementById("targetSksHeaderBtn").textContent =
    `Target: ${targetSks} SKS`;

  if (m.attention.length > 0) {
    const topCourse = m.attention[0];
    document.getElementById("bannerAlertTitle").textContent =
      `${m.attention.length} Mata Kuliah Bernilai C/D/E`;
    document.getElementById("bannerAlertDesc").textContent =
      `Terbesar: ${topCourse.name} (${topCourse.sks} SKS, nilai ${topCourse.grade}). Klik untuk simulasi ulang.`;
  } else {
    document.getElementById("bannerAlertTitle").textContent =
      "Tidak Ada Nilai C/D/E Bermasalah";
    document.getElementById("bannerAlertDesc").textContent =
      "Belum ada atau tidak ada nilai C/D/E. Klik untuk membuka kalkulator simulasi.";
  }

  document.getElementById("oneLineSummary").textContent =
    `IPK saat ini ${m.ipk.toFixed(2)} dengan ${m.passedSks} dari ${targetSks} SKS lulus; terdapat ${m.attention.length} mata kuliah bernilai C/D/E.`;

  const hidden = Boolean(state.gpaHidden);
  document.getElementById("statIpk").textContent = hidden
    ? "•.••"
    : m.ipk.toFixed(2);
  document.getElementById("statDeltaIps").textContent = latestSem
    ? `IPS Sem.${latestSem.sem}: ${hidden ? "•.••" : latestSem.ips.toFixed(2)}`
    : "IPS 0.00";
  document.getElementById("statPredicate").textContent = getPredicate(m.ipk);
  document.getElementById("statHeroSub").textContent =
    `${m.passedSks} / ${targetSks} SKS Lulus`;

  const pctPass = Math.min(100, Math.round((m.passedSks / targetSks) * 100));
  document.getElementById("statSksPass").textContent =
    `${m.passedSks} / ${targetSks} SKS`;
  document.getElementById("statSksBar").style.width = `${pctPass}%`;
  document.getElementById("statSksTaken").textContent =
    `Ditempuh: ${m.totalSks} SKS (${pctPass}% lulus)`;
  document.getElementById("statSksLeft").textContent =
    `Sisa: ${Math.max(0, targetSks - m.passedSks)} SKS`;

  const actBox = document.getElementById("recentActivityList");
  if (!state.courses.length) {
    actBox.innerHTML = `<p class="text-xs text-slate-500 bg-sageCanvas p-3 rounded-2xl">Belum ada mata kuliah tercatat. Klik Input KHS untuk memulai.</p>`;
  } else {
    actBox.innerHTML = [...state.courses]
      .slice(-4)
      .reverse()
      .map((c) => {
        const isLow = ["C", "D", "E"].includes(c.grade);
        return `
        <div class="flex items-center justify-between gap-2.5 p-2.5 rounded-2xl bg-sageCanvas border border-emerald-950/5 text-xs tabular-nums">
          <div class="flex items-center gap-2.5 min-w-0">
            <span class="w-8 h-8 rounded-xl ${isLow ? "bg-amber-100 text-amber-800" : "bg-sageSoft text-emeraldDark"} flex items-center justify-center shrink-0">
              <i data-lucide="${isLow ? "alert-circle" : "check-circle-2"}" class="w-4 h-4"></i>
            </span>
            <div class="min-w-0">
              <p class="font-bold text-slate-900 truncate">${escapeHtml(c.name)}</p>
              <p class="text-[10px] text-slate-500">Sem. ${Number(c.sem)} • ${Number(c.sks)} SKS</p>
            </div>
          </div>
          <span class="px-2 py-0.5 rounded-lg ${isLow ? "bg-amber-100 text-amber-900" : "bg-white text-emeraldDark"} font-extrabold text-[11px] shrink-0">${escapeHtml(c.grade)}</span>
        </div>
      `;
      })
      .join("");
  }

  renderPlanUI();
  renderChart(m.semSeries);
  renderDistribution(m.dist, m.totalSks);
  renderMultiRetakeCalculator(m);
  renderTargetSimulator(m);
  renderTranscript();
  refreshIcons();
}

function renderChart(series) {
  const svg = document.getElementById("trendSvg");
  const readout = document.getElementById("chartReadout");
  if (!series.length) {
    svg.innerHTML = `<text x="270" y="90" text-anchor="middle" fill="#64748b" font-size="12">Belum ada data semester</text>`;
    readout.textContent = "Belum ada data semester";
    return;
  }

  const activePt =
    series.find((s) => s.sem === state.selectedSemPoint) ||
    series[series.length - 1];
  readout.textContent = `Sem. ${activePt.sem} (${activePt.sks} SKS) • IPS ${activePt.ips.toFixed(2)} • IPK ${activePt.ipk.toFixed(2)}`;

  const padL = 34,
    padR = 16,
    padT = 16,
    padB = 26;
  const w = 540 - padL - padR;
  const h = 175 - padT - padB;
  const toX = (idx) =>
    series.length === 1 ? padL + w / 2 : padL + (idx / (series.length - 1)) * w;
  const toY = (val) => padT + h - (Math.max(0, Math.min(4, val)) / 4) * h;

  let grid = "";
  [0, 2, 3, 4].forEach((v) => {
    const y = toY(v);
    grid += `<line x1="${padL}" y1="${y}" x2="${540 - padR}" y2="${y}" stroke="#dce8e0" stroke-dasharray="3 3"/>`;
    grid += `<text x="${padL - 6}" y="${y + 4}" text-anchor="end" fill="#64748b" font-size="10">${v.toFixed(1)}</text>`;
  });

  const ipsPath = series
    .map((d, i) => `${i === 0 ? "M" : "L"} ${toX(i)} ${toY(d.ips)}`)
    .join(" ");
  const ipkPath = series
    .map((d, i) => `${i === 0 ? "M" : "L"} ${toX(i)} ${toY(d.ipk)}`)
    .join(" ");

  let points = "";
  series.forEach((d, i) => {
    const x = toX(i);
    const yIps = toY(d.ips);
    const yIpk = toY(d.ipk);
    const isSel = d.sem === activePt.sem;
    points += `<text x="${x}" y="166" text-anchor="middle" fill="#475569" font-size="10" font-weight="700">S${d.sem}</text>`;
    points += `<circle cx="${x}" cy="${yIpk}" r="${isSel ? 5 : 3.5}" fill="#14b8a6" stroke="#fff" stroke-width="1.5" class="cursor-pointer" onclick="selectSem(${d.sem})"/>`;
    points += `<circle cx="${x}" cy="${yIps}" r="${isSel ? 5.5 : 4}" fill="#228B53" stroke="#fff" stroke-width="1.5" class="cursor-pointer" onclick="selectSem(${d.sem})"/>`;
  });

  svg.innerHTML = `
    ${grid}
    <path d="${ipkPath}" fill="none" stroke="#14b8a6" stroke-width="2.5" stroke-dasharray="4 3"/>
    <path d="${ipsPath}" fill="none" stroke="#228B53" stroke-width="3" stroke-linecap="round"/>
    ${points}
  `;
}

function selectSem(sem) {
  state.selectedSemPoint = sem;
  saveLocalCache();
  renderAll();
}

function renderDistribution(dist, totalSks) {
  document.getElementById("distTotalSks").textContent = `${totalSks} SKS`;
  const items = [
    {
      label: "A+ / A",
      sks: dist.A,
      bar: "bg-emeraldLeaf",
      pill: "bg-sageSoft text-emerald-950",
    },
    {
      label: "B+ / B",
      sks: dist.B,
      bar: "bg-teal-500",
      pill: "bg-teal-50 text-teal-900",
    },
    {
      label: "C",
      sks: dist.C,
      bar: "bg-amber-400",
      pill: "bg-amber-50 text-amber-900",
    },
    {
      label: "D / E",
      sks: dist.DE,
      bar: "bg-rose-500",
      pill: "bg-rose-50 text-rose-900",
    },
  ];

  document.getElementById("stackedBar").innerHTML = items
    .map((it) => {
      const pct = totalSks > 0 ? (it.sks / totalSks) * 100 : 0;
      return `<div class="${it.bar} h-full transition-all duration-300" style="width: ${pct}%"></div>`;
    })
    .join("");

  document.getElementById("gradeGrid").innerHTML = items
    .map(
      (it) => `
    <div class="${it.pill} rounded-xl px-3 py-2">
      <div class="text-[10px] font-bold opacity-75">${it.label}</div>
      <div class="text-xs font-extrabold mt-0.5">${it.sks} SKS</div>
    </div>
  `,
    )
    .join("");
}

function renderMultiRetakeCalculator(m) {
  const listEl = document.getElementById("attentionCheckboxList");
  const rowsEl = document.getElementById("retakeTargetRows");
  const applyBtn = document.getElementById("applyRetakeBtn");

  if (!m.attention.length) {
    listEl.innerHTML = `<div class="rounded-2xl bg-sageCanvas p-5 text-center text-xs font-semibold text-slate-600">Tidak ada mata kuliah bernilai C, D, atau E untuk diulang.</div>`;
    rowsEl.innerHTML = `<div class="rounded-2xl bg-sageCanvas p-4 text-center text-xs text-slate-500">Belum ada mata kuliah yang dipilih.</div>`;
    document.getElementById("checkedSummaryBadge").textContent =
      "0 dipilih • 0 SKS";
    document.getElementById("retakeCombinedIpk").textContent = m.ipk.toFixed(2);
    document.getElementById("retakeBaseIpkLabel").textContent =
      `IPK awal: ${m.ipk.toFixed(2)}`;
    document.getElementById("retakeCombinedDiff").textContent = "+0.00";
    document.getElementById("retakePointsGainLabel").textContent =
      "Selisih bobot: +0.0";
    applyBtn.classList.add("hidden");
    return;
  }

  listEl.innerHTML = m.attention
    .map((c) => {
      const sel = state.retakeSelections[String(c.id)] || {
        checked: false,
        targetGrade: "B",
      };
      const isChecked = Boolean(sel.checked);
      return `
      <label class="flutter-tap flex items-center justify-between gap-3 p-3 rounded-2xl border ${isChecked ? "border-emeraldLeaf bg-sageSoft/55" : "border-slate-200/80 bg-white"} cursor-pointer">
        <div class="flex items-center gap-3 min-w-0">
          <input type="checkbox" ${isChecked ? "checked" : ""} onchange="toggleRetakeCheck(${Number(c.id)}, this.checked)" class="w-4 h-4 rounded accent-emerald-700 cursor-pointer shrink-0">
          <div class="min-w-0">
            <div class="flex items-center gap-1.5">
              <span class="px-2 py-0.5 rounded-lg bg-amber-100 text-amber-900 text-[10px] font-extrabold">${escapeHtml(c.grade)}</span>
              <span class="text-[11px] font-bold text-slate-500 tabular-nums">${Number(c.sks)} SKS • Sem. ${Number(c.sem)}</span>
            </div>
            <p class="text-xs sm:text-sm font-extrabold text-slate-900 truncate mt-0.5">${escapeHtml(c.name)}</p>
          </div>
        </div>
        <span class="text-[11px] font-extrabold ${isChecked ? "text-emeraldDark" : "text-slate-400"} shrink-0">
          ${isChecked ? `→ ${escapeHtml(sel.targetGrade)}` : "Centang"}
        </span>
      </label>
    `;
    })
    .join("");

  const checkedCourses = m.attention.filter(
    (c) => state.retakeSelections[String(c.id)]?.checked,
  );
  const checkedSks = checkedCourses.reduce(
    (sum, c) => sum + Number(c.sks || 0),
    0,
  );
  applyBtn.classList.toggle("hidden", checkedCourses.length === 0);

  let pointsDelta = 0;
  if (!checkedCourses.length) {
    rowsEl.innerHTML = `<div class="rounded-2xl bg-sageCanvas p-4 text-center text-xs text-slate-500">Centang minimal 1 mata kuliah di samping untuk mengatur nilai target.</div>`;
  } else {
    rowsEl.innerHTML = checkedCourses
      .map((c) => {
        const key = String(c.id);
        const targetGrade = state.retakeSelections[key]?.targetGrade || "B";
        const sks = Number(c.sks || 0);
        const oldPt = GRADE_POINTS[c.grade] ?? 0;
        const newPt = GRADE_POINTS[targetGrade] ?? 3.0;
        const itemDeltaPts = sks * (newPt - oldPt);
        pointsDelta += itemDeltaPts;

        const optionsHtml = RETAKE_TARGET_OPTIONS.map(
          (opt) =>
            `<option value="${opt}" ${targetGrade === opt ? "selected" : ""}>${opt} (${GRADE_POINTS[opt].toFixed(1)})</option>`,
        ).join("");

        return `
        <div class="p-3 rounded-2xl bg-sageCanvas border border-emerald-950/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 tabular-nums">
          <div class="min-w-0">
            <p class="text-xs font-extrabold text-slate-900 truncate">${escapeHtml(c.name)}</p>
            <p class="text-[11px] text-slate-500">
              ${sks} SKS • Awal <strong class="text-slate-700">${escapeHtml(c.grade)}</strong> (${oldPt.toFixed(1)})
              <span class="text-emerald-800 font-bold">• +${itemDeltaPts.toFixed(1)} bobot</span>
            </p>
          </div>
          <select aria-label="Target nilai untuk ${escapeHtml(c.name)}" onchange="changeRetakeTarget(${Number(c.id)}, this.value)" class="px-2.5 py-1.5 rounded-xl bg-white border border-emerald-800/20 text-xs font-extrabold text-emeraldDark shrink-0 cursor-pointer">
            ${optionsHtml}
          </select>
        </div>
      `;
      })
      .join("");
  }

  const newTotalPts = m.totalPoints + pointsDelta;
  const newIpk = m.totalSks > 0 ? newTotalPts / m.totalSks : 0;
  const ipkDiff = newIpk - m.ipk;

  document.getElementById("checkedSummaryBadge").textContent =
    `${checkedCourses.length} dipilih • ${checkedSks} SKS`;
  document.getElementById("retakeCombinedIpk").textContent = newIpk.toFixed(2);
  document.getElementById("retakeBaseIpkLabel").textContent =
    `IPK awal: ${m.ipk.toFixed(2)} (${m.totalSks} SKS)`;
  document.getElementById("retakeCombinedDiff").textContent =
    `${ipkDiff >= 0 ? "+" : ""}${ipkDiff.toFixed(2)} IPK`;
  document.getElementById("retakePointsGainLabel").textContent =
    `Selisih bobot: ${pointsDelta >= 0 ? "+" : ""}${pointsDelta.toFixed(1)}`;
}

async function applyRetakeToTranscript() {
  const m = computeMetrics();
  const checkedCourses = m.attention.filter(
    (c) => state.retakeSelections[String(c.id)]?.checked,
  );
  if (!checkedCourses.length) return;

  for (const c of checkedCourses) {
    const key = String(c.id);
    const target = state.retakeSelections[key]?.targetGrade || "B";
    await cloudUpdateCourse(c.id, { ...c, grade: target });
    delete state.retakeSelections[key];
  }

  renderAll();
  showToast(`${checkedCourses.length} nilai mata kuliah diperbarui ke cloud!`);
}

function toggleRetakeCheck(courseId, isChecked) {
  const key = String(courseId);
  const current = state.retakeSelections[key] || {
    checked: false,
    targetGrade: "B",
  };
  state.retakeSelections[key] = { ...current, checked: Boolean(isChecked) };
  saveLocalCache();
  renderAll();
}

function changeRetakeTarget(courseId, targetGrade) {
  const key = String(courseId);
  const validGrade = RETAKE_TARGET_OPTIONS.includes(targetGrade)
    ? targetGrade
    : "B";
  const current = state.retakeSelections[key] || {
    checked: true,
    targetGrade: "B",
  };
  state.retakeSelections[key] = {
    ...current,
    checked: true,
    targetGrade: validGrade,
  };
  saveLocalCache();
  renderAll();
}

function selectAllAttention(checked) {
  const m = computeMetrics();
  m.attention.forEach((c) => {
    const key = String(c.id);
    const current = state.retakeSelections[key] || {
      checked: false,
      targetGrade: "B",
    };
    state.retakeSelections[key] = { ...current, checked: Boolean(checked) };
  });
  saveLocalCache();
  renderAll();
}

function renderTargetSimulator(m = computeMetrics()) {
  const simSks = Number(document.getElementById("simSksSlider").value);
  const pctA = Number(document.getElementById("simASlider").value);
  const cSks = Math.min(
    simSks,
    Number(document.getElementById("simCSlider").value),
  );

  const sksA = Math.round((pctA / 100) * (simSks - cSks));
  const sksB = Math.max(0, simSks - cSks - sksA);

  const simPts = sksA * 4.0 + sksB * 3.0 + cSks * 2.0;
  const simIps = simSks > 0 ? simPts / simSks : 0;

  const combSks = m.totalSks + simSks;
  const combPts = m.totalPoints + simPts;
  const combIpk = combSks > 0 ? combPts / combSks : 0;
  const diff = combIpk - m.ipk;

  document.getElementById("simSksVal").textContent = `${simSks} SKS`;
  document.getElementById("simAVal").textContent = `${pctA}% (~${sksA} SKS)`;
  document.getElementById("simCVal").textContent = `${cSks} SKS`;

  document.getElementById("simIpsPill").textContent =
    `IPS ${simIps.toFixed(2)}`;
  document.getElementById("simNewIpk").textContent = combIpk.toFixed(2);
  document.getElementById("simDiffLabel").textContent =
    `${diff >= 0 ? "+" : ""}${diff.toFixed(2)} dari IPK kini`;
  document.getElementById("simBreakdown").textContent =
    `Komposisi: ${sksA} SKS nilai A • ${sksB} SKS nilai B • ${cSks} SKS nilai C (Total kumulatif ${combSks} SKS).`;
}

function renderTranscript() {
  const selFilter = document.getElementById("filterSemesterSelect");
  const gradeFilter = document.getElementById("filterGradeSelect").value;
  const query = document
    .getElementById("searchTranscriptInput")
    .value.trim()
    .toLowerCase();
  const prevFilter = selFilter.value;
  const sems = [...new Set(state.courses.map((c) => Number(c.sem)))]
    .filter((n) => !Number.isNaN(n))
    .sort((a, b) => a - b);

  selFilter.innerHTML =
    `<option value="all">Semua Semester</option>` +
    sems.map((s) => `<option value="${s}">Semester ${s}</option>`).join("");
  if ([...selFilter.options].some((o) => o.value === prevFilter))
    selFilter.value = prevFilter;

  const filtered = state.courses.filter((c) => {
    const matchSem =
      selFilter.value === "all" || Number(c.sem) === Number(selFilter.value);
    const matchGrade =
      gradeFilter === "all" ||
      (gradeFilter === "low" && ["C", "D", "E"].includes(c.grade)) ||
      (gradeFilter === "high" && ["A+", "A"].includes(c.grade));
    const matchQuery =
      !query ||
      String(c.name).toLowerCase().includes(query) ||
      String(c.code || "")
        .toLowerCase()
        .includes(query);
    return matchSem && matchGrade && matchQuery;
  });

  const tbody = document.getElementById("transcriptTableBody");
  if (!filtered.length) {
    tbody.innerHTML = `<tr><td colspan="5" class="py-6 text-center text-slate-400">Belum ada mata kuliah yang tercatat atau sesuai filter.</td></tr>`;
  } else {
    tbody.innerHTML = filtered
      .map((c) => {
        const isGood = ["A+", "A"].includes(c.grade);
        const isMid = ["B+", "B"].includes(c.grade);
        const badgeClass = isGood
          ? "bg-sageSoft text-emerald-950"
          : isMid
            ? "bg-teal-100 text-teal-900"
            : "bg-amber-100 text-amber-900";

        return `
        <tr class="hover:bg-sageCanvas/70">
          <td class="py-3 px-4 font-bold text-slate-600">S${Number(c.sem)}</td>
          <td class="py-3 px-4">
            <span class="font-extrabold text-slate-900">${escapeHtml(c.name)}</span>
            <span class="block text-[11px] text-slate-400">${escapeHtml(c.code || "-")}</span>
          </td>
          <td class="py-3 px-4 font-bold text-slate-700">${Number(c.sks)}</td>
          <td class="py-3 px-4">
            <span class="px-2 py-0.5 rounded-lg text-[11px] font-extrabold ${badgeClass}">${escapeHtml(c.grade)}</span>
          </td>
          <td class="py-3 px-4 text-right whitespace-nowrap">
            <button type="button" onclick="openEditCourseModal(${Number(c.id)})" class="flutter-tap p-1.5 rounded-lg text-emeraldDark hover:bg-sageSoft cursor-pointer mr-1" title="Edit Mata Kuliah">
              <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
            </button>
            <button type="button" onclick="deleteCourse(${Number(c.id)})" class="flutter-tap p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer" title="Hapus Mata Kuliah">
              <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
            </button>
          </td>
        </tr>
      `;
      })
      .join("");
  }

  const refSel = document.getElementById("reflectionSemSelect");
  const prevRef = refSel.value;
  const semOptions = sems.length ? sems : [1, 2, 3, 4];
  refSel.innerHTML = semOptions
    .map((s) => `<option value="${s}">Semester ${s}</option>`)
    .join("");
  if ([...refSel.options].some((o) => o.value === prevRef))
    refSel.value = prevRef;
  loadReflectionInput();
  refreshIcons();
}

function loadReflectionInput() {
  const sem = Number(document.getElementById("reflectionSemSelect").value || 1);
  document.getElementById("reflectionTextarea").value =
    state.reflections[sem] || "";
}

async function saveReflection() {
  const sem = Number(document.getElementById("reflectionSemSelect").value || 1);
  const content = document.getElementById("reflectionTextarea").value.trim();
  await cloudSaveReflection(sem, content);
  showToast(`Refleksi Semester ${sem} tersimpan.`);
}

function openKhsModal(mode) {
  document.getElementById("editCourseId").value = "";
  document.getElementById("inpName").value = "";
  document.getElementById("inpCode").value = "";
  document.getElementById("khsModal").classList.remove("hidden");
  const isImport = mode === "import";
  document.getElementById("khsModalTitle").textContent = isImport
    ? "Impor Data KHS (Teks)"
    : "Input Mata Kuliah";
  document.getElementById("manualFormBox").classList.toggle("hidden", isImport);
  document
    .getElementById("importFormBox")
    .classList.toggle("hidden", !isImport);
  refreshIcons();
}

function openEditCourseModal(id) {
  const course = state.courses.find((c) => Number(c.id) === Number(id));
  if (!course) return;

  document.getElementById("editCourseId").value = course.id;
  document.getElementById("inpSem").value = course.sem;
  document.getElementById("inpCode").value = course.code || "";
  document.getElementById("inpName").value = course.name;
  document.getElementById("inpSks").value = course.sks;
  document.getElementById("inpGrade").value = course.grade;

  document.getElementById("khsModalTitle").textContent = "Edit Mata Kuliah";
  document.getElementById("manualFormBox").classList.remove("hidden");
  document.getElementById("importFormBox").classList.add("hidden");
  document.getElementById("khsModal").classList.remove("hidden");
  refreshIcons();
}

function closeKhsModal() {
  document.getElementById("khsModal").classList.add("hidden");
}

async function saveCourseManual() {
  const editId = document.getElementById("editCourseId").value;
  const sem = Number(document.getElementById("inpSem").value);
  const code = document.getElementById("inpCode").value.trim();
  const name = document.getElementById("inpName").value.trim();
  const sks = Number(document.getElementById("inpSks").value);
  const grade = document.getElementById("inpGrade").value;

  if (!name || !sem || sem < 1) {
    showToast("Lengkapi nama mata kuliah dan semester.");
    return;
  }

  closeKhsModal();

  if (editId) {
    await cloudUpdateCourse(editId, { sem, code, name, sks, grade });
    showToast("Perubahan mata kuliah disimpan.");
  } else {
    await cloudAddCourse({ sem, code, name, sks, grade });
    showToast("Mata kuliah ditambahkan.");
  }

  renderAll();
}

async function importCoursesText() {
  const lines = document
    .getElementById("importText")
    .value.split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  let added = 0;

  for (let idx = 0; idx < lines.length; idx++) {
    const parts = lines[idx].split(",").map((p) => p.trim());
    if (parts.length < 4) continue;
    const sem = Number(parts[0]);
    const code = parts.length >= 5 ? parts[1] : `MK${idx + 1}`;
    const name = parts.length >= 5 ? parts[2] : parts[1];
    const sks = Number(parts.length >= 5 ? parts[3] : parts[2]);
    const grade = (parts.length >= 5 ? parts[4] : parts[3]).toUpperCase();

    if (sem > 0 && name && sks > 0 && GRADE_POINTS[grade] !== undefined) {
      await cloudAddCourse({ sem, code, name, sks, grade });
      added++;
    }
  }

  closeKhsModal();
  document.getElementById("importText").value = "";
  renderAll();
  showToast(
    added
      ? `${added} mata kuliah berhasil diimpor.`
      : "Tidak ada baris valid yang terdeteksi.",
  );
}

async function deleteCourse(id) {
  delete state.retakeSelections[String(id)];
  await cloudDeleteCourse(id);
  renderAll();
  showToast("Mata kuliah dihapus.");
}

function exportBackupJson() {
  const dataStr = JSON.stringify(state, null, 2);
  const blob = new Blob([dataStr], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `StudiKHS_Backup_${state.studentName.replace(/\s+/g, "_")}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast("File backup berhasil diunduh.");
}

async function resetDemoData() {
  if (supabaseClient && state.studentId) {
    await Promise.all([
      supabaseClient.from("courses").delete().eq("student_id", state.studentId),
      supabaseClient
        .from("reflections")
        .delete()
        .eq("student_id", state.studentId),
    ]);
    await fetchCloudRecords();
  }

  state.courses = [];
  state.reflections = {};
  state.retakeSelections = {};
  state.selectedSemPoint = null;
  saveLocalCache();
  closeProModal();
  renderAll();
  showToast("Data transkrip dikosongkan.");
}

window.addEventListener("DOMContentLoaded", async () => {
  switchPage(state.activePage || "home");
  await initCloudSync();
  renderAll();
});
