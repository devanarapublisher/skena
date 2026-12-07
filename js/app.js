function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function showToast(message, type = "info") {
  const container = document.getElementById("toastContainer");
  if (!container) return;

  const palette = {
    success: "bg-emeraldDark text-white border-emerald-950",
    error: "bg-rose-700 text-white border-rose-900",
    info: "bg-slate-900 text-white border-slate-800",
  };

  const toast = document.createElement("div");
  toast.className = `pointer-events-auto rounded-2xl border px-4 py-3 text-xs font-bold shadow-lg flex items-center justify-between gap-3 ${
    palette[type] || palette.info
  }`;
  toast.innerHTML = `<span>${escapeHtml(message)}</span>`;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transition = "opacity 0.2s ease";
    setTimeout(() => toast.remove(), 200);
  }, 2800);
}

function setSyncBusy(busy, label = "MySQL Terhubung") {
  appState.isSyncing = busy;
  const sideText = document.getElementById("syncStatusText");
  if (sideText) {
    sideText.textContent = busy ? label : "MySQL Terhubung";
  }
}

function applyWorkspaceData(data) {
  if (data.student) {
    appState.student = { ...appState.student, ...data.student };
  }
  if (Array.isArray(data.courses)) {
    appState.courses = data.courses;
  }
  if (data.reflections && typeof data.reflections === "object") {
    appState.reflections = data.reflections;
  }
}

function switchPage(pageName) {
  const validPages = ["home", "attention", "target", "transcript"];
  const target = validPages.includes(pageName) ? pageName : "home";
  appState.activePage = target;
  localStorage.setItem(STORAGE_KEYS.ACTIVE_PAGE, target);

  validPages.forEach((p) => {
    const sec = document.getElementById(`page-${p}`);
    if (sec) sec.classList.toggle("hidden", p !== target);
  });

  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.nav === target);
  });

  if (target === "attention") renderAttentionPage();
  if (target === "target") renderTargetSimulator();
  if (target === "transcript") {
    populateSemesterFilters();
    renderTranscript();
    loadReflectionInput();
  }

  window.scrollTo({ top: 0, behavior: "smooth" });
}

function toggleGpaVisibility() {
  appState.hideGpa = !appState.hideGpa;
  localStorage.setItem(STORAGE_KEYS.HIDE_GPA, appState.hideGpa ? "1" : "0");
  renderHome();
  if (window.lucide) window.lucide.createIcons();
}

function rotateQuote() {
  appState.quoteIndex = (appState.quoteIndex + 1) % MOTIVATIONAL_QUOTES.length;
  const qEl = document.getElementById("quoteText");
  if (qEl) qEl.textContent = MOTIVATIONAL_QUOTES[appState.quoteIndex];
}

function renderHeaderAndPlan() {
  const metrics = computeAcademicMetrics();
  const semLabel = `Sem. ${metrics.latestSemesterNum}`;
  const isPro = appState.student.plan_tier === "pro";

  const setText = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };

  setText("sideSemBadge", semLabel);
  setText("topSemBadge", semLabel);
  setText("sideStudentName", appState.student.student_name || "Mahasiswa");
  setText(
    "greetingHeading",
    `Halo, ${appState.student.student_name || "Mahasiswa"}!`,
  );
  setText("targetSksHeaderBtn", `Target: ${appState.student.target_sks} SKS`);
  setText("sideAlertCount", String(metrics.attentionCourses.length));

  setText("sidePlanBadge", isPro ? "Pro Aktif" : "Gratis");
  setText("topPlanPill", isPro ? "Pro" : "Gratis");
  setText("topProBtnText", isPro ? "Pro ✓" : "Pro");
  setText(
    "sideProBtnLabel",
    isPro ? "Kelola Paket Pro" : "Buka Pro (Bayar Lunas)",
  );
  setText(
    "sidePlanDesc",
    isPro
      ? `Aktif: ${appState.student.plan_label}. Data tersimpan di MySQL.`
      : "Tersimpan di database MySQL. Buka Pro untuk akses penuh & cadangan data.",
  );
}

function renderHome() {
  const metrics = computeAcademicMetrics();
  const targetSks = Math.max(1, Number(appState.student.target_sks) || 144);
  const passPct = Math.min(
    100,
    Math.round((metrics.totalSksPass / targetSks) * 100),
  );
  const sksLeft = Math.max(0, targetSks - metrics.totalSksPass);

  const setText = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };

  const eyeIcon = document.getElementById("eyeIcon");
  if (eyeIcon) {
    eyeIcon.setAttribute("data-lucide", appState.hideGpa ? "eye-off" : "eye");
  }

  setText("statIpk", appState.hideGpa ? "•.••" : metrics.ipk.toFixed(2));
  setText("statDeltaIps", `IPS ${metrics.latestIps.toFixed(2)}`);
  setText("statPredicate", getPredicate(metrics.ipk, metrics.totalSksPass));
  setText("statHeroSub", `${metrics.totalSksPass} / ${targetSks} SKS Lulus`);

  setText(
    "oneLineSummary",
    appState.courses.length === 0
      ? "Belum ada mata kuliah tercatat. Tekan tombol + atau upload PDF transkrip untuk mulai."
      : `IPK ${appState.hideGpa ? "tersembunyi" : metrics.ipk.toFixed(2)} dari ${
          metrics.totalSksTaken
        } SKS ditempuh (${metrics.totalSksPass} SKS lulus).`,
  );

  const attCount = metrics.attentionCourses.length;
  setText(
    "bannerAlertTitle",
    attCount > 0
      ? `${attCount} Mata Kuliah Bernilai C+ / C / D / E`
      : "Tidak Ada Nilai C+ / C / D / E",
  );
  setText(
    "bannerAlertDesc",
    attCount > 0
      ? "Klik untuk simulasi ulang beberapa mata kuliah sekaligus"
      : "Pertahankan performa nilai mata kuliahmu saat ini",
  );

  setText("statSksTaken", `Ditempuh: ${metrics.totalSksTaken} SKS`);
  setText("statSksPass", `${metrics.totalSksPass} / ${targetSks} SKS`);
  setText("statSksLeft", `Sisa: ${sksLeft} SKS (${passPct}%)`);
  const barEl = document.getElementById("statSksBar");
  if (barEl) barEl.style.width = `${passPct}%`;

  const actList = document.getElementById("recentActivityList");
  if (actList) {
    const recent = [...appState.courses].slice(-4).reverse();
    if (recent.length === 0) {
      actList.innerHTML = `<p class="text-xs text-slate-400 py-2">Belum ada aktivitas mata kuliah.</p>`;
    } else {
      actList.innerHTML = recent
        .map(
          (c) => `
          <div class="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-sageCanvas">
            <div class="min-w-0">
              <p class="text-xs font-bold text-slate-800 truncate">${escapeHtml(c.name)}</p>
              <p class="text-[10px] text-slate-500">Sem ${c.semester} • ${c.sks} SKS</p>
            </div>
            <span class="px-2.5 py-1 rounded-xl bg-white text-emeraldDark font-extrabold text-xs shrink-0">${escapeHtml(
              c.grade,
            )}</span>
          </div>
        `,
        )
        .join("");
    }
  }

  const qEl = document.getElementById("quoteText");
  if (qEl) qEl.textContent = MOTIVATIONAL_QUOTES[appState.quoteIndex];

  renderTrendChart(metrics.trendSeries);
  renderGradeDistribution(metrics.gradeSksMap, metrics.totalSksTaken);
}

function renderTrendChart(series) {
  const svg = document.getElementById("trendSvg");
  const readout = document.getElementById("chartReadout");
  if (!svg) return;

  if (!series || series.length === 0) {
    svg.innerHTML = `<text x="270" y="92" text-anchor="middle" fill="#64748b" font-size="12" font-weight="600">Input nilai beberapa semester untuk melihat grafik tren</text>`;
    if (readout) readout.textContent = "Menunggu data semester";
    return;
  }

  const w = 540;
  const h = 175;
  const padL = 36;
  const padR = 20;
  const padT = 18;
  const padB = 30;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const minSem = 1;
  const maxSem = Math.max(2, ...series.map((d) => Number(d.semester) || 1));

  const getX = (sem) => {
    const s = Number(sem) || 1;
    if (maxSem === minSem) return padL + plotW / 2;
    return padL + ((s - minSem) / (maxSem - minSem)) * plotW;
  };

  const getY = (val) => {
    const clamped = Math.max(0, Math.min(4, Number(val) || 0));
    return padT + plotH - (clamped / 4) * plotH;
  };

  let gridHtml = "";
  [0, 1, 2, 3, 4].forEach((tick) => {
    const y = getY(tick);
    gridHtml += `
      <line x1="${padL}" y1="${y}" x2="${w - padR}" y2="${y}" stroke="#e2e8f0" stroke-dasharray="3 3" />
      <text x="${padL - 8}" y="${y + 4}" text-anchor="end" fill="#64748b" font-size="10" font-weight="700">${tick.toFixed(1)}</text>
    `;
  });

  let xAxisHtml = "";
  for (let s = minSem; s <= maxSem; s++) {
    const x = getX(s);
    xAxisHtml += `
      <text x="${x}" y="${h - 8}" text-anchor="middle" fill="#475569" font-size="10" font-weight="700">S${s}</text>
    `;
  }

  const activePt = appState.selectedChartSem
    ? series.find(
        (s) => Number(s.semester) === Number(appState.selectedChartSem),
      ) || series[series.length - 1]
    : series[series.length - 1];

  let linesAndAreaHtml = "";
  if (series.length > 1) {
    const ipsCoords = series.map((d) => `${getX(d.semester)},${getY(d.ips)}`);
    const ipkCoords = series.map((d) => `${getX(d.semester)},${getY(d.ipk)}`);
    const baseY = getY(0);
    const firstX = getX(series[0].semester);
    const lastX = getX(series[series.length - 1].semester);

    const areaPoints = [
      `${firstX},${baseY}`,
      ...ipsCoords,
      `${lastX},${baseY}`,
    ].join(" ");

    linesAndAreaHtml = `
      <defs>
        <linearGradient id="ipsAreaGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#228B53" stop-opacity="0.22" />
          <stop offset="100%" stop-color="#228B53" stop-opacity="0.01" />
        </linearGradient>
      </defs>
      <polygon points="${areaPoints}" fill="url(#ipsAreaGrad)" />
      <polyline fill="none" stroke="#14b8a6" stroke-width="2.5" stroke-dasharray="5 3" points="${ipkCoords.join(" ")}" />
      <polyline fill="none" stroke="#228B53" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" points="${ipsCoords.join(" ")}" />
    `;
  }

  let dotsHtml = "";
  series.forEach((d) => {
    const x = getX(d.semester);
    const yIps = getY(d.ips);
    const yIpk = getY(d.ipk);
    const isSelected =
      activePt && Number(activePt.semester) === Number(d.semester);

    dotsHtml += `
      <line x1="${x}" y1="${padT}" x2="${x}" y2="${getY(0)}" stroke="${isSelected ? "#228B53" : "transparent"}" stroke-width="1" stroke-dasharray="2 2" />
      <circle cx="${x}" cy="${yIpk}" r="${isSelected ? "5.5" : "4.5"}" fill="#14b8a6" stroke="#fff" stroke-width="1.5" class="cursor-pointer" onclick="selectChartPoint(${d.semester}, ${d.ips.toFixed(2)}, ${d.ipk.toFixed(2)}, ${d.sks})" />
      <circle cx="${x}" cy="${yIps}" r="${isSelected ? "6.5" : "5"}" fill="#228B53" stroke="#fff" stroke-width="1.5" class="cursor-pointer" onclick="selectChartPoint(${d.semester}, ${d.ips.toFixed(2)}, ${d.ipk.toFixed(2)}, ${d.sks})" />
    `;
  });

  svg.innerHTML = `
    ${gridHtml}
    ${xAxisHtml}
    ${linesAndAreaHtml}
    ${dotsHtml}
  `;

  if (readout && activePt) {
    const noteSuffix =
      series.length === 1
        ? " • Tambah nilai di semester lain untuk garis tren"
        : "";
    readout.textContent = `Sem ${activePt.semester}: IPS ${activePt.ips.toFixed(2)} • IPK ${activePt.ipk.toFixed(2)} (${activePt.sks} SKS)${noteSuffix}`;
  }
}

function selectChartPoint(sem, ips, ipk, sks = null) {
  appState.selectedChartSem = Number(sem);
  const metrics = computeAcademicMetrics();
  renderTrendChart(metrics.trendSeries);

  const readout = document.getElementById("chartReadout");
  if (readout) {
    const sksPart = sks !== null ? ` (${sks} SKS)` : "";
    readout.textContent = `Sem ${sem}: IPS ${Number(ips).toFixed(2)} • IPK ${Number(ipk).toFixed(2)}${sksPart}`;
  }
}

function renderGradeDistribution(gradeSksMap, totalSks) {
  const bar = document.getElementById("stackedBar");
  const grid = document.getElementById("gradeGrid");
  const totalEl = document.getElementById("distTotalSks");
  if (totalEl) totalEl.textContent = `${totalSks} SKS`;

  if (!bar || !grid) return;

  if (totalSks === 0) {
    bar.innerHTML = "";
    grid.innerHTML = `<p class="col-span-full text-[11px] text-slate-400">Belum ada distribusi nilai.</p>`;
    return;
  }

  bar.innerHTML = GRADE_ORDER.filter((g) => gradeSksMap[g] > 0)
    .map((g) => {
      const pct = (gradeSksMap[g] / totalSks) * 100;
      return `<div style="width:${pct}%; background:${GRADE_COLORS[g] || "#228B53"}" title="${g}: ${gradeSksMap[g]} SKS"></div>`;
    })
    .join("");

  grid.innerHTML = GRADE_ORDER.filter((g) => gradeSksMap[g] > 0)
    .map(
      (g) => `
      <div class="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-sageCanvas text-[11px]">
        <span class="font-extrabold text-slate-800">${g}</span>
        <span class="font-bold text-slate-500">${gradeSksMap[g]} SKS</span>
      </div>
    `,
    )
    .join("");
}

function renderAttentionPage() {
  const metrics = computeAcademicMetrics();
  const list = metrics.attentionCourses;

  const badge = document.getElementById("attentionCountBadge");
  if (badge) badge.textContent = `${list.length} Matkul`;

  const cbContainer = document.getElementById("attentionCheckboxList");
  const targetRows = document.getElementById("retakeTargetRows");
  if (!cbContainer || !targetRows) return;

  if (list.length === 0) {
    cbContainer.innerHTML = `<p class="text-xs text-slate-500 py-4 text-center">Mantap! Tidak ada mata kuliah bernilai C+ / C / D / E.</p>`;
    targetRows.innerHTML = `<p class="text-xs text-slate-400">Pilih mata kuliah di sebelah kiri untuk simulasi.</p>`;
    updateRetakeCalculation(metrics);
    return;
  }

  list.forEach((c) => {
    if (!appState.retakeTargetGrades[c.id]) {
      appState.retakeTargetGrades[c.id] = "B+";
    }
  });

  cbContainer.innerHTML = list
    .map((c) => {
      const checked = appState.selectedRetakeIds.has(c.id);
      return `
        <label class="flex items-center justify-between gap-3 p-3 rounded-2xl border ${
          checked
            ? "border-emeraldLeaf bg-sageSoft/60"
            : "border-slate-100 bg-sageCanvas"
        } cursor-pointer">
          <div class="flex items-center gap-2.5 min-w-0">
            <input type="checkbox" ${checked ? "checked" : ""} onchange="toggleRetakeCourse(${
              c.id
            })" class="w-4 h-4 accent-emerald-700 cursor-pointer" />
            <div class="min-w-0">
              <p class="text-xs font-extrabold text-slate-800 truncate">${escapeHtml(c.name)}</p>
              <p class="text-[10px] text-slate-500">Sem ${c.semester} • ${c.sks} SKS • Nilai saat ini: <strong class="text-amber-800">${escapeHtml(
                c.grade,
              )}</strong></p>
            </div>
          </div>
          <span class="px-2 py-0.5 rounded-lg bg-amber-100 text-amber-900 text-[10px] font-extrabold shrink-0">${
            c.sks
          } SKS</span>
        </label>
      `;
    })
    .join("");

  const selectedItems = list.filter((c) =>
    appState.selectedRetakeIds.has(c.id),
  );
  if (selectedItems.length === 0) {
    targetRows.innerHTML = `<p class="text-xs text-slate-400 py-2">Centang minimal 1 mata kuliah untuk mengatur target nilai.</p>`;
  } else {
    targetRows.innerHTML = selectedItems
      .map((c) => {
        const currentTarget = appState.retakeTargetGrades[c.id] || "B+";
        const optionsHtml = ["A+", "A", "A-", "B+", "B", "B-", "C+"]
          .map(
            (g) =>
              `<option value="${g}" ${currentTarget === g ? "selected" : ""}>${g} (${getGradePoint(
                g,
              ).toFixed(1)})</option>`,
          )
          .join("");

        return `
          <div class="flex items-center justify-between gap-2 p-2.5 rounded-2xl bg-sageCanvas">
            <div class="min-w-0">
              <p class="text-xs font-bold text-slate-800 truncate">${escapeHtml(c.name)}</p>
              <p class="text-[10px] text-slate-500">${c.sks} SKS • Awal: ${escapeHtml(c.grade)}</p>
            </div>
            <select onchange="changeRetakeTarget(${
              c.id
            }, this.value)" class="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-extrabold cursor-pointer">
              ${optionsHtml}
            </select>
          </div>
        `;
      })
      .join("");
  }

  updateRetakeCalculation(metrics);
}

function toggleRetakeCourse(courseId) {
  if (appState.selectedRetakeIds.has(courseId)) {
    appState.selectedRetakeIds.delete(courseId);
  } else {
    appState.selectedRetakeIds.add(courseId);
  }
  renderAttentionPage();
}

function changeRetakeTarget(courseId, newGrade) {
  appState.retakeTargetGrades[courseId] = newGrade;
  updateRetakeCalculation(computeAcademicMetrics());
}

function selectAllAttention(selectAll) {
  const metrics = computeAcademicMetrics();
  appState.selectedRetakeIds.clear();
  if (selectAll) {
    metrics.attentionCourses.forEach((c) =>
      appState.selectedRetakeIds.add(c.id),
    );
  }
  renderAttentionPage();
}

function updateRetakeCalculation(metrics) {
  const selected = metrics.attentionCourses.filter((c) =>
    appState.selectedRetakeIds.has(c.id),
  );
  const totalSelectedSks = selected.reduce(
    (sum, c) => sum + (Number(c.sks) || 0),
    0,
  );

  let pointsGain = 0;
  const simulatedCourses = appState.courses.map((c) => {
    if (!appState.selectedRetakeIds.has(c.id)) return c;
    const targetGrade = appState.retakeTargetGrades[c.id] || "B+";
    const oldPt = getGradePoint(c.grade);
    const newPt = getGradePoint(targetGrade);
    const sks = Number(c.sks) || 0;
    if (newPt > oldPt) {
      pointsGain += (newPt - oldPt) * sks;
    }
    return { ...c, grade: newPt > oldPt ? targetGrade : c.grade };
  });

  const simMetrics = computeAcademicMetrics(simulatedCourses);
  const diffIpk = simMetrics.ipk - metrics.ipk;

  const badge = document.getElementById("checkedSummaryBadge");
  if (badge)
    badge.textContent = `${selected.length} dipilih • ${totalSelectedSks} SKS`;

  const estIpk = document.getElementById("retakeCombinedIpk");
  if (estIpk) estIpk.textContent = simMetrics.ipk.toFixed(2);

  const baseLabel = document.getElementById("retakeBaseIpkLabel");
  if (baseLabel) baseLabel.textContent = `IPK awal: ${metrics.ipk.toFixed(2)}`;

  const diffEl = document.getElementById("retakeCombinedDiff");
  if (diffEl) {
    diffEl.textContent = `${diffIpk >= 0 ? "+" : ""}${diffIpk.toFixed(2)}`;
  }

  const gainEl = document.getElementById("retakePointsGainLabel");
  if (gainEl) {
    gainEl.textContent = `Selisih bobot: ${pointsGain >= 0 ? "+" : ""}${pointsGain.toFixed(1)}`;
  }
}

async function applyRetakeToTranscript() {
  const metrics = computeAcademicMetrics();
  const selected = metrics.attentionCourses.filter((c) =>
    appState.selectedRetakeIds.has(c.id),
  );
  if (selected.length === 0) {
    showToast("Pilih minimal 1 mata kuliah terlebih dahulu.", "info");
    return;
  }

  const updates = selected.map((c) => ({
    id: c.id,
    grade: appState.retakeTargetGrades[c.id] || "B+",
  }));

  try {
    setSyncBusy(true, "Menerapkan nilai...");
    const data = await callApi("apply_retakes", { updates });
    applyWorkspaceData(data);
    appState.selectedRetakeIds.clear();
    renderAll();
    showToast("Nilai perbaikan berhasil diterapkan ke database.", "success");
  } catch (err) {
    showToast(err.message || "Gagal menerapkan nilai ulang.", "error");
  } finally {
    setSyncBusy(false);
  }
}

function renderTargetSimulator() {
  const metrics = computeAcademicMetrics();
  const nextSks = Number(document.getElementById("simSksSlider")?.value || 18);
  const pctA = Number(document.getElementById("simASlider")?.value || 50);
  const maxCSks = Math.min(
    nextSks,
    Number(document.getElementById("simCSlider")?.value || 0),
  );

  const sksA = Math.min(nextSks, Math.round((pctA / 100) * nextSks));
  const sksC = Math.min(maxCSks, Math.max(0, nextSks - sksA));
  const sksB = Math.max(0, nextSks - sksA - sksC);

  const nextPoints = sksA * 4.0 + sksB * 3.0 + sksC * 2.0;
  const simIps = nextSks > 0 ? nextPoints / nextSks : 0;

  const combinedSks = metrics.totalSksTaken + nextSks;
  const combinedPoints = metrics.totalPoints + nextPoints;
  const simIpk = combinedSks > 0 ? combinedPoints / combinedSks : 0;
  const diff = simIpk - metrics.ipk;

  const setText = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };

  setText("simSksVal", `${nextSks} SKS`);
  setText("simAVal", `${pctA}% (${sksA} SKS)`);
  setText("simCVal", `${sksC} SKS`);
  setText("simIpsPill", `IPS ${simIps.toFixed(2)}`);
  setText("simNewIpk", simIpk.toFixed(2));
  setText("simDiffLabel", `${diff >= 0 ? "+" : ""}${diff.toFixed(2)}`);
  setText(
    "simBreakdown",
    `Komposisi ${nextSks} SKS: A = ${sksA} SKS, B = ${sksB} SKS, C = ${sksC} SKS. Total kumulatif menjadi ${combinedSks} SKS.`,
  );
}

function populateSemesterFilters() {
  const sems = Array.from(
    new Set([1, ...appState.courses.map((c) => Number(c.semester) || 1)]),
  ).sort((a, b) => a - b);

  const filterSel = document.getElementById("filterSemesterSelect");
  if (filterSel) {
    const prev = filterSel.value;
    filterSel.innerHTML =
      `<option value="all">Semua Semester</option>` +
      sems.map((s) => `<option value="${s}">Semester ${s}</option>`).join("");
    if (Array.from(filterSel.options).some((o) => o.value === prev)) {
      filterSel.value = prev;
    }
  }

  const refSel = document.getElementById("reflectionSemSelect");
  if (refSel) {
    const prevRef = refSel.value;
    const allSems = Array.from({ length: 14 }, (_, i) => i + 1);
    refSel.innerHTML = allSems
      .map((s) => {
        const hasNote = Boolean((appState.reflections[String(s)] || "").trim());
        return `<option value="${s}">Semester ${s}${hasNote ? " ✓" : ""}</option>`;
      })
      .join("");
    if (
      prevRef &&
      Array.from(refSel.options).some((o) => o.value === prevRef)
    ) {
      refSel.value = prevRef;
    }
  }
}

function renderTranscript() {
  const tbody = document.getElementById("transcriptTableBody");
  if (!tbody) return;

  const q = (document.getElementById("searchTranscriptInput")?.value || "")
    .trim()
    .toLowerCase();
  const semFilter =
    document.getElementById("filterSemesterSelect")?.value || "all";
  const gradeFilter =
    document.getElementById("filterGradeSelect")?.value || "all";

  const filtered = appState.courses.filter((c) => {
    const matchSem = semFilter === "all" || String(c.semester) === semFilter;
    const g = String(c.grade || "").toUpperCase();
    const matchGrade =
      gradeFilter === "all" ||
      (gradeFilter === "low" && LOW_GRADES.includes(g)) ||
      (gradeFilter === "high" && HIGH_GRADES.includes(g));
    const matchText =
      !q ||
      String(c.name || "")
        .toLowerCase()
        .includes(q) ||
      String(c.code || "")
        .toLowerCase()
        .includes(q);
    return matchSem && matchGrade && matchText;
  });

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" class="py-6 px-4 text-center text-slate-400">Tidak ada mata kuliah yang cocok.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered
    .map(
      (c) => `
      <tr class="hover:bg-sageCanvas/70">
        <td class="py-3 px-4 font-bold text-slate-700">S${c.semester}</td>
        <td class="py-3 px-4">
          <p class="font-extrabold text-slate-900">${escapeHtml(c.name)}</p>
          ${
            c.code
              ? `<p class="text-[11px] font-mono text-slate-500">${escapeHtml(c.code)}</p>`
              : ""
          }
        </td>
        <td class="py-3 px-4 font-bold text-slate-700">${c.sks}</td>
        <td class="py-3 px-4">
          <span class="px-2.5 py-1 rounded-xl bg-sageSoft text-emeraldDark font-extrabold">${escapeHtml(
            c.grade,
          )}</span>
        </td>
        <td class="py-3 px-4 text-right space-x-2 whitespace-nowrap">
          <button type="button" onclick="openEditCourseModal(${
            c.id
          })" class="text-emeraldLeaf font-bold hover:underline cursor-pointer">Edit</button>
          <button type="button" onclick="deleteCourseItem(${
            c.id
          })" class="text-rose-600 font-bold hover:underline cursor-pointer">Hapus</button>
        </td>
      </tr>
    `,
    )
    .join("");
}

function loadReflectionInput() {
  const sem = document.getElementById("reflectionSemSelect")?.value || "1";
  const ta = document.getElementById("reflectionTextarea");
  if (ta) {
    ta.value = appState.reflections[String(sem)] || "";
  }
}

async function saveReflection() {
  const sem = Number(
    document.getElementById("reflectionSemSelect")?.value || 1,
  );
  const note = document.getElementById("reflectionTextarea")?.value || "";

  try {
    setSyncBusy(true, "Menyimpan refleksi...");
    const data = await callApi("save_reflection", { semester: sem, note });
    applyWorkspaceData(data);
    populateSemesterFilters();
    document.getElementById("reflectionSemSelect").value = String(sem);
    showToast(`Catatan refleksi Semester ${sem} tersimpan.`, "success");
  } catch (err) {
    showToast(err.message || "Gagal menyimpan refleksi.", "error");
  } finally {
    setSyncBusy(false);
  }
}

function openKhsModal(mode = "manual") {
  const modal = document.getElementById("khsModal");
  const manualBox = document.getElementById("manualFormBox");
  const importBox = document.getElementById("importFormBox");
  const title = document.getElementById("khsModalTitle");
  if (!modal || !manualBox || !importBox) return;

  if (mode === "import") {
    manualBox.classList.add("hidden");
    importBox.classList.remove("hidden");
    if (title) title.textContent = "Upload PDF / Impor Mata Kuliah";
  } else {
    document.getElementById("editCourseId").value = "";
    document.getElementById("inpCode").value = "";
    document.getElementById("inpName").value = "";
    document.getElementById("inpSks").value = "3";
    document.getElementById("inpGrade").value = "B";
    manualBox.classList.remove("hidden");
    importBox.classList.add("hidden");
    if (title) title.textContent = "Input Mata Kuliah";
  }

  modal.classList.remove("hidden");
  if (window.lucide) window.lucide.createIcons();
}

function openEditCourseModal(courseId) {
  const c = appState.courses.find((item) => item.id === courseId);
  if (!c) return;

  openKhsModal("manual");
  document.getElementById("khsModalTitle").textContent = "Edit Mata Kuliah";
  document.getElementById("editCourseId").value = String(c.id);
  document.getElementById("inpSem").value = String(c.semester);
  document.getElementById("inpCode").value = c.code || "";
  document.getElementById("inpName").value = c.name || "";
  document.getElementById("inpSks").value = String(c.sks);
  document.getElementById("inpGrade").value = c.grade || "B";
}

function closeKhsModal() {
  document.getElementById("khsModal")?.classList.add("hidden");
}

async function saveCourseManual() {
  const idVal = document.getElementById("editCourseId")?.value || "";
  const semester = Number(document.getElementById("inpSem")?.value || 1);
  const code = (document.getElementById("inpCode")?.value || "").trim();
  const name = (document.getElementById("inpName")?.value || "").trim();
  const sks = Number(document.getElementById("inpSks")?.value || 3);
  const grade = document.getElementById("inpGrade")?.value || "B";

  if (!name) {
    showToast("Nama mata kuliah wajib diisi.", "error");
    return;
  }

  try {
    setSyncBusy(true, "Menyimpan matkul...");
    const payload = { semester, code, name, sks, grade };
    if (idVal) payload.id = Number(idVal);

    const data = await callApi("save_course", payload);
    applyWorkspaceData(data);
    closeKhsModal();
    renderAll();
    showToast(
      idVal ? "Mata kuliah diperbarui." : "Mata kuliah ditambahkan.",
      "success",
    );
  } catch (err) {
    showToast(err.message || "Gagal menyimpan mata kuliah.", "error");
  } finally {
    setSyncBusy(false);
  }
}

async function importCoursesText() {
  const raw = document.getElementById("importText")?.value || "";
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const parsed = [];
  lines.forEach((line) => {
    const parts = line.split(",").map((p) => p.trim());
    if (parts.length < 4) return;
    const semester = Math.max(1, Math.min(14, Number(parts[0]) || 1));
    const code = parts.length >= 5 ? parts[1] : "";
    const name = parts.length >= 5 ? parts[2] : parts[1];
    const sks = Math.max(
      1,
      Math.min(24, Number(parts.length >= 5 ? parts[3] : parts[2]) || 3),
    );
    const gradeRaw = (parts.length >= 5 ? parts[4] : parts[3]).toUpperCase();
    const grade = GRADE_ORDER.includes(gradeRaw) ? gradeRaw : "B";
    if (name) {
      parsed.push({ semester, code, name, sks, grade });
    }
  });

  if (parsed.length === 0) {
    showToast(
      "Format baris belum sesuai. Contoh: 1, TI101, Algoritma, 3, B+",
      "error",
    );
    return;
  }

  try {
    setSyncBusy(true, "Mengimpor data...");
    const data = await callApi("bulk_add_courses", { courses: parsed });
    applyWorkspaceData(data);
    document.getElementById("importText").value = "";
    closeKhsModal();
    renderAll();
    showToast(
      `${data.inserted_count || parsed.length} mata kuliah berhasil diimpor.`,
      "success",
    );
  } catch (err) {
    showToast(err.message || "Gagal mengimpor mata kuliah.", "error");
  } finally {
    setSyncBusy(false);
  }
}

async function deleteCourseItem(courseId) {
  try {
    setSyncBusy(true, "Menghapus...");
    const data = await callApi("delete_course", { id: courseId });
    applyWorkspaceData(data);
    renderAll();
    showToast("Mata kuliah dihapus.", "success");
  } catch (err) {
    showToast(err.message || "Gagal menghapus mata kuliah.", "error");
  } finally {
    setSyncBusy(false);
  }
}

async function resetDemoData() {
  if (!confirm("Kosongkan semua data mata kuliah pada kode akses ini?")) return;
  try {
    setSyncBusy(true, "Mengosongkan...");
    const data = await callApi("clear_courses", {});
    applyWorkspaceData(data);
    appState.selectedRetakeIds.clear();
    renderAll();
    showToast("Semua data transkrip dikosongkan.", "info");
  } catch (err) {
    showToast(err.message || "Gagal mengosongkan data.", "error");
  } finally {
    setSyncBusy(false);
  }
}

function openProModal() {
  const modal = document.getElementById("proModal");
  const activeBox = document.getElementById("proActiveBox");
  const label = document.getElementById("proStatusLabel");
  if (!modal) return;

  if (appState.student.plan_tier === "pro") {
    activeBox?.classList.remove("hidden");
    if (label) label.textContent = `Aktif: ${appState.student.plan_label}`;
  } else {
    activeBox?.classList.add("hidden");
  }

  modal.classList.remove("hidden");
  if (window.lucide) window.lucide.createIcons();
}

function closeProModal() {
  document.getElementById("proModal")?.classList.add("hidden");
}

async function activateProSim(planLabel) {
  try {
    setSyncBusy(true, "Mengaktifkan paket...");
    const data = await callApi("set_plan", {
      plan_tier: "pro",
      plan_label: planLabel,
    });
    applyWorkspaceData(data);
    renderAll();
    openProModal();
    showToast(`Paket "${planLabel}" diaktifkan (simulasi).`, "success");
  } catch (err) {
    showToast(err.message || "Gagal mengaktifkan paket.", "error");
  } finally {
    setSyncBusy(false);
  }
}

async function deactivateProSim() {
  try {
    setSyncBusy(true, "Mengubah paket...");
    const data = await callApi("set_plan", {
      plan_tier: "trial",
      plan_label: "Gratis / Uji Coba",
    });
    applyWorkspaceData(data);
    renderAll();
    openProModal();
    showToast("Kembali ke paket Gratis / Uji Coba.", "info");
  } catch (err) {
    showToast(err.message || "Gagal mengubah paket.", "error");
  } finally {
    setSyncBusy(false);
  }
}

function exportBackupJson() {
  const payload = {
    exported_at: new Date().toISOString(),
    student: appState.student,
    courses: appState.courses,
    reflections: appState.reflections,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `studikhs-${appState.student.access_code || "backup"}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast("Cadangan data (.json) diunduh.", "success");
}

function openProfileModal() {
  const modal = document.getElementById("profileModal");
  if (!modal) return;
  document.getElementById("inpStudentName").value =
    appState.student.student_name || "Mahasiswa";
  document.getElementById("inpTargetSks").value = String(
    appState.student.target_sks || 144,
  );
  document.getElementById("syncCodeDisplay").value =
    appState.student.access_code || "";
  document.getElementById("inpSwitchSyncCode").value = "";
  modal.classList.remove("hidden");
  if (window.lucide) window.lucide.createIcons();
}

function closeProfileModal() {
  document.getElementById("profileModal")?.classList.add("hidden");
}

async function saveProfileSettings() {
  const studentName =
    (document.getElementById("inpStudentName")?.value || "").trim() ||
    "Mahasiswa";
  const targetSks = Number(
    document.getElementById("inpTargetSks")?.value || 144,
  );

  try {
    setSyncBusy(true, "Menyimpan profil...");
    const data = await callApi("save_profile", {
      student_name: studentName,
      target_sks: targetSks,
    });
    applyWorkspaceData(data);
    closeProfileModal();
    renderAll();
    showToast("Profil & target SKS tersimpan.", "success");
  } catch (err) {
    showToast(err.message || "Gagal menyimpan profil.", "error");
  } finally {
    setSyncBusy(false);
  }
}

function copySyncCode() {
  const code = appState.student.access_code || "";
  if (!code) return;
  navigator.clipboard?.writeText(code);
  showToast(`Kode akses ${code} disalin.`, "success");
}

async function switchDeviceToken() {
  const rawCode = (document.getElementById("inpSwitchSyncCode")?.value || "")
    .trim()
    .toUpperCase();
  if (!rawCode) {
    showToast("Masukkan kode akses terlebih dahulu.", "error");
    return;
  }

  try {
    setSyncBusy(true, "Memuat data kode...");
    const data = await callApi("switch_code", {}, rawCode);
    applyWorkspaceData(data);
    appState.selectedRetakeIds.clear();
    closeProfileModal();
    renderAll();
    showToast(
      `Data dimuat untuk kode ${appState.student.access_code}.`,
      "success",
    );
  } catch (err) {
    showToast(err.message || "Kode akses tidak ditemukan.", "error");
  } finally {
    setSyncBusy(false);
  }
}

function renderAll() {
  renderHeaderAndPlan();
  renderHome();
  if (appState.activePage === "attention") renderAttentionPage();
  if (appState.activePage === "target") renderTargetSimulator();
  if (appState.activePage === "transcript") {
    populateSemesterFilters();
    renderTranscript();
    loadReflectionInput();
  }
  if (window.lucide) {
    window.lucide.createIcons();
  }
}

document.addEventListener("DOMContentLoaded", async () => {
  switchPage(appState.activePage);
  try {
    setSyncBusy(true, "Memuat dari MySQL...");
    const data = await callApi("bootstrap");
    applyWorkspaceData(data);
  } catch (err) {
    showToast(
      err.message ||
        "Tidak dapat terhubung ke api.php / MySQL. Cek konfigurasi server.",
      "error",
    );
  } finally {
    setSyncBusy(false);
    renderAll();
  }
});
