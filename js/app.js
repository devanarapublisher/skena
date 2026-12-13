const SIM_COURSES_STORAGE_KEY = "studikhs_sim_sem7_courses_v1";

function normalizeCourseName(name = "") {
  return String(name).toLowerCase().replace(/\s+/g, " ").trim();
}

function getGradePoint(grade) {
  const up = String(grade || "").toUpperCase();
  return typeof GRADE_POINTS !== "undefined" &&
    Object.prototype.hasOwnProperty.call(GRADE_POINTS, up)
    ? GRADE_POINTS[up]
    : 0;
}

function getRetakePairKey(oldCourse, newCourse) {
  return `${Number(oldCourse.id)}->${Number(newCourse.id)}`;
}

function isExactCourseMatch(a, b) {
  const codeA = String(a.code || "")
    .trim()
    .toLowerCase();
  const codeB = String(b.code || "")
    .trim()
    .toLowerCase();
  if (codeA && codeB && codeA === codeB) return true;
  const nameA = normalizeCourseName(a.name);
  const nameB = normalizeCourseName(b.name);
  return Boolean(nameA && nameB && nameA === nameB);
}

function isSimilarCourseName(a, b) {
  if (isExactCourseMatch(a, b)) return true;
  const stop = new Set([
    "sistem",
    "pengantar",
    "dasar",
    "dan",
    "di",
    "untuk",
    "praktik",
    "praktikum",
  ]);
  const tokens = (s) =>
    normalizeCourseName(s)
      .split(" ")
      .filter((w) => w && !stop.has(w));
  const tA = tokens(a?.name || "");
  const tB = tokens(b?.name || "");
  if (!tA.length || !tB.length) return false;
  const nameA = tA.join(" ");
  const nameB = tB.join(" ");
  if (nameA.includes(nameB) || nameB.includes(nameA)) return true;
  const common = tA.filter((w) => tB.includes(w));
  return common.length >= 2;
}

function isLowAttentionGrade(grade) {
  return ["E", "C", "C+"].includes(String(grade || "").toUpperCase());
}

function findRetakeCandidates(course, allCourses = []) {
  const curSem = Number(course.semester || 1);
  const curPoint = getGradePoint(course.grade);
  return (allCourses || [])
    .filter((other) => {
      if (Number(other.id) === Number(course.id)) return false;
      if (Number(other.semester || 1) <= curSem) return false;
      if (getGradePoint(other.grade) <= curPoint) return false;
      return isSimilarCourseName(course, other);
    })
    .sort((a, b) => {
      const semDiff = Number(a.semester || 1) - Number(b.semester || 1);
      if (semDiff !== 0) return semDiff;
      const exactDiff =
        Number(isExactCourseMatch(course, b)) -
        Number(isExactCourseMatch(course, a));
      if (exactDiff !== 0) return exactDiff;
      return Number(a.id || 0) - Number(b.id || 0);
    });
}

// Exact match otomatis, mirip butuh konfirmasi
function resolveReplacementForCourse(course, allCourses = []) {
  if (!isLowAttentionGrade(course.grade)) return null;
  const confirmations = appState.retakeConfirmations || {};
  const candidates = findRetakeCandidates(course, allCourses);
  for (const cand of candidates) {
    const key = getRetakePairKey(course, cand);
    if (confirmations[key] === true) return cand;
  }
  for (const cand of candidates) {
    const key = getRetakePairKey(course, cand);
    if (confirmations[key] === false) continue;
    if (isExactCourseMatch(course, cand)) return cand;
  }
  return null;
}

function getPendingRetakePrompts(attentionCourses = [], allCourses = []) {
  const confirmations = appState.retakeConfirmations || {};
  const prompts = [];
  (attentionCourses || []).forEach((course) => {
    const hasExact = findRetakeCandidates(course, allCourses).some((c) =>
      isExactCourseMatch(course, c),
    );
    if (hasExact) return;
    const candidates = findRetakeCandidates(course, allCourses);
    if (candidates.length === 0) return;
    const unansweredCand = candidates.find((cand) => {
      const key = getRetakePairKey(course, cand);
      return typeof confirmations[key] !== "boolean";
    });
    if (!unansweredCand) return;
    prompts.push({
      key: getRetakePairKey(course, unansweredCand),
      oldCourse: course,
      newCourse: unansweredCand,
    });
  });
  return prompts;
}

// Simpan ke localStorage biar gak hilang pas refresh
function answerRetakeConfirmation(pairKey, isRetake) {
  appState.retakeConfirmations = {
    ...(appState.retakeConfirmations || {}),
    [String(pairKey)]: Boolean(isRetake),
  };
  try {
    localStorage.setItem(
      "retakeConfirmations",
      JSON.stringify(appState.retakeConfirmations),
    );
  } catch (e) {}
  updateChromeUi();
  renderCurrentView();
}

function resetRetakeConfirmations() {
  appState.retakeConfirmations = {};
  try {
    localStorage.removeItem("retakeConfirmations");
  } catch (e) {}
  updateChromeUi();
  renderCurrentView();
}

function linkRetakeCourse(oldCourseId, newCourseId) {
  const key = `${Number(oldCourseId)}->${Number(newCourseId)}`;
  answerRetakeConfirmation(key, true);
}

function getLatestTranscriptSemester(
  courses = appState.courses,
  student = appState.student,
) {
  const fromCourses = Array.isArray(courses)
    ? courses.reduce((maxSem, c) => {
        const s = Number(c?.semester || 0);
        return s > maxSem ? s : maxSem;
      }, 0)
    : 0;

  if (fromCourses > 0) return fromCourses;

  const fromStudent = Number(
    student?.current_semester ||
      student?.semester ||
      student?.active_semester ||
      0,
  );
  if (fromStudent > 0) return fromStudent;

  const sems = getAvailableSemesters();
  return sems.length > 0 ? Number(sems[sems.length - 1]) : 1;
}

function getStudentIdentitySubtitle(student = appState.student) {
  const nim = String(student?.nim || student?.nim_or_note || "").trim();
  const email = String(student?.email || "").trim();

  if (nim) return nim;
  if (email) return email;
  return "Tersimpan di Perangkat";
}

function getAcademicOverview() {
  const courses = Array.isArray(appState.courses) ? appState.courses : [];
  const targetSks = Math.max(1, Number(appState.student?.target_sks || 144));

  if (courses.length === 0) {
    return {
      hasData: false,
      sksTempuh: 0,
      sksLulus: 0,
      sksGagal: 0,
      sisaSks: targetSks,
      targetSks,
      totalPoints: 0,
      ipkLulus: null,
      ipkTotal: null,
      activeAttentionCourses: [],
      fixedCourses: [],
      pendingPrompts: [],
    };
  }

  let sksTempuh = 0;
  let sksLulus = 0;
  let sksGagal = 0;
  let totalPoints = 0;

  const activeAttentionCourses = [];
  const fixedCourses = [];

  courses.forEach((c) => {
    const sks = Math.max(0, Number(c.sks || 0));
    const grade = String(c.grade || "").toUpperCase();
    const point = getGradePoint(grade);
    const replacement = resolveReplacementForCourse(c, courses);

    const isSameCode =
      String(c.code || "")
        .trim()
        .toLowerCase() &&
      String(c.code || "")
        .trim()
        .toLowerCase() ===
        String(replacement?.code || "")
          .trim()
          .toLowerCase();
    const isSameName =
      normalizeCourseName(c.name) === normalizeCourseName(replacement?.name);
    const isReplacedSameCourse =
      grade === "E" && replacement && isSameCode && isSameName;

    if (!isReplacedSameCourse) sksTempuh += sks;

    totalPoints += point * sks;

    if (grade !== "E") {
      sksLulus += sks;
    }

    if (grade === "E") {
      if (replacement) {
        const newPoint = getGradePoint(replacement.grade);
        fixedCourses.push({
          ...c,
          replacementGrade: String(replacement.grade || "").toUpperCase(),
          replacementSemester: Number(replacement.semester || 1),
          gradeDiff: Number((newPoint - point).toFixed(2)),
        });
      } else {
        sksGagal += sks;
        activeAttentionCourses.push(c);
      }
    } else if (grade === "C" || grade === "C+") {
      if (replacement) {
        const newPoint = getGradePoint(replacement.grade);
        fixedCourses.push({
          ...c,
          replacementGrade: String(replacement.grade || "").toUpperCase(),
          replacementSemester: Number(replacement.semester || 1),
          gradeDiff: Number((newPoint - point).toFixed(2)),
        });
      } else {
        activeAttentionCourses.push(c);
      }
    }
  });

  const sisaSks = Math.max(0, targetSks - sksLulus);
  const ipkLulus = sksLulus > 0 ? totalPoints / sksLulus : 0;
  const ipkTotal = sksTempuh > 0 ? totalPoints / sksTempuh : 0;

  return {
    hasData: true,
    sksTempuh,
    sksLulus,
    sksGagal,
    sisaSks,
    targetSks,
    totalPoints,
    ipkLulus,
    ipkTotal,
    activeAttentionCourses,
    fixedCourses,
    pendingPrompts: getPendingRetakePrompts(activeAttentionCourses, courses),
  };
}

// === SIMULASI SEMESTER BEBAS (TERPISAH DARI TRANSKRIP ASLI, BISA EDIT SEM/MK/SKS/NILAI) ===
function getDefaultSimSemester() {
  const active = Number(appState.activeSemester || 0);
  if (active > 0) return active;
  return Math.max(
    7,
    Number(
      getLatestTranscriptSemester(appState.courses, appState.student) || 7,
    ),
  );
}

function normalizeSimSemester(semValue) {
  const parsed = Number(semValue);
  if (!Number.isFinite(parsed) || parsed < 1) {
    return getDefaultSimSemester();
  }
  return Math.max(1, Math.min(14, Math.round(parsed)));
}

function normalizeSimCourseItem(c, idx = 0) {
  return {
    id: Number(c?.id || Date.now() + idx),
    semester: normalizeSimSemester(c?.semester),
    name: String(c?.name || "").trim(),
    sks: Math.max(1, Math.min(24, Number(c?.sks || 3))),
    predictedGrade: normalizeClientGrade(c?.predictedGrade || "B+"),
  };
}

function loadSimCoursesFromStorage() {
  try {
    const raw = JSON.parse(
      localStorage.getItem(SIM_COURSES_STORAGE_KEY) || "[]",
    );
    if (!Array.isArray(raw)) return [];
    return raw
      .map((c, idx) => normalizeSimCourseItem(c, idx))
      .filter((c) => c.name.length > 0);
  } catch (_e) {
    return [];
  }
}

function saveSimCoursesToStorage(list) {
  try {
    localStorage.setItem(SIM_COURSES_STORAGE_KEY, JSON.stringify(list || []));
  } catch (_e) {}
}

function ensureSimCoursesState() {
  if (!Array.isArray(appState.simCourses)) {
    appState.simCourses = loadSimCoursesFromStorage();
  } else {
    appState.simCourses = appState.simCourses
      .map((c, idx) => normalizeSimCourseItem(c, idx))
      .filter((c) => c.name.length > 0);
  }
  if (
    typeof appState.editingSimCourseId !== "number" &&
    appState.editingSimCourseId !== null
  ) {
    appState.editingSimCourseId = null;
  }
  return appState.simCourses;
}

// Sinkronkan slider Simulator Target saat daftar MK simulasi berubah
function syncTargetSimulatorFromSimCourses() {
  const nextSksInput = document.getElementById("nextSemSksInput");
  const projIpsInput = document.getElementById("projectedIpsInput");
  if (!nextSksInput && !projIpsInput) return;

  const proj = getSimSem7Projection();
  if (proj.hasSimCourses && proj.simSks > 0) {
    const clampedSks = Math.max(1, Math.min(24, Math.round(proj.simSks)));
    const clampedIps = Math.max(
      0,
      Math.min(4, Number(proj.avgPredictedIps.toFixed(2))),
    );
    if (nextSksInput) nextSksInput.value = String(clampedSks);
    if (projIpsInput) projIpsInput.value = clampedIps.toFixed(2);
  } else {
    if (nextSksInput) nextSksInput.value = "20";
    if (projIpsInput) projIpsInput.value = "3.60";
  }

  recalculateTargetSimulator({ skipSimRender: true });
}

function addSimCourse(name, sks, predictedGrade = "B+", semester = null) {
  const cleanName = String(name || "").trim();
  const cleanSks = Math.max(1, Math.min(24, Number(sks || 3)));
  const cleanGrade = normalizeClientGrade(predictedGrade || "B+");
  const cleanSem = normalizeSimSemester(
    semester ??
      document.getElementById("simCourseSemInput")?.value ??
      getDefaultSimSemester(),
  );

  if (!cleanName) {
    showToast("Isi nama mata kuliah simulasi dulu.", "error");
    return;
  }

  const list = ensureSimCoursesState();
  list.push({
    id: Date.now() + Math.floor(Math.random() * 1000),
    semester: cleanSem,
    name: cleanName,
    sks: cleanSks,
    predictedGrade: cleanGrade,
  });

  appState.simCourses = list;
  saveSimCoursesToStorage(list);
  renderSimSem7();
  syncTargetSimulatorFromSimCourses();
}

function startEditSimCourse(simId) {
  ensureSimCoursesState();
  appState.editingSimCourseId = Number(simId);
  renderSimSem7();
}

function cancelEditSimCourse() {
  appState.editingSimCourseId = null;
  renderSimSem7();
}

function updateSimCourse(simId, patch = {}) {
  const targetId = Number(simId);
  const list = ensureSimCoursesState();
  const idx = list.findIndex((c) => Number(c.id) === targetId);
  if (idx === -1) return;

  const current = list[idx];
  const nextName =
    patch.name !== undefined ? String(patch.name).trim() : current.name;
  if (!nextName) {
    showToast("Nama mata kuliah tidak boleh kosong.", "error");
    return;
  }

  list[idx] = {
    ...current,
    semester:
      patch.semester !== undefined
        ? normalizeSimSemester(patch.semester)
        : current.semester,
    name: nextName,
    sks:
      patch.sks !== undefined
        ? Math.max(1, Math.min(24, Number(patch.sks || 3)))
        : current.sks,
    predictedGrade:
      patch.predictedGrade !== undefined
        ? normalizeClientGrade(patch.predictedGrade)
        : current.predictedGrade,
  };

  appState.simCourses = list;
  appState.editingSimCourseId = null;
  saveSimCoursesToStorage(list);
  renderSimSem7();
  syncTargetSimulatorFromSimCourses();
  showToast("Item simulasi diperbarui.", "success");
}

function saveInlineSimCourseEdit(simId) {
  const idNum = Number(simId);
  const semVal = document.getElementById(`editSimSem_${idNum}`)?.value;
  const nameVal = document.getElementById(`editSimName_${idNum}`)?.value;
  const sksVal = document.getElementById(`editSimSks_${idNum}`)?.value;
  const gradeVal = document.getElementById(`editSimGrade_${idNum}`)?.value;

  updateSimCourse(idNum, {
    semester: semVal,
    name: nameVal,
    sks: sksVal,
    predictedGrade: gradeVal,
  });
}

function removeSimCourse(simId) {
  const targetId = Number(simId);
  if (Number(appState.editingSimCourseId) === targetId) {
    appState.editingSimCourseId = null;
  }
  const list = ensureSimCoursesState().filter((c) => Number(c.id) !== targetId);
  appState.simCourses = list;
  saveSimCoursesToStorage(list);
  renderSimSem7();
  syncTargetSimulatorFromSimCourses();
}

function clearSimCourses() {
  appState.simCourses = [];
  appState.editingSimCourseId = null;
  saveSimCoursesToStorage([]);
  renderSimSem7();
  syncTargetSimulatorFromSimCourses();
}

function getSimSem7Projection() {
  const ov = getAcademicOverview();
  const simList = ensureSimCoursesState();
  let simSks = 0;
  let simPoints = 0;

  simList.forEach((c) => {
    const sks = Math.max(0, Number(c.sks || 0));
    const pt = getGradePoint(c.predictedGrade);
    simSks += sks;
    simPoints += pt * sks;
  });

  const basePoints = ov.hasData ? Number(ov.totalPoints || 0) : 0;
  const baseSksLulus = ov.hasData ? Number(ov.sksLulus || 0) : 0;
  const targetSks = Math.max(
    1,
    Number(ov.targetSks || appState.student?.target_sks || 144),
  );

  const totalCombinedSks = baseSksLulus + simSks;
  const projectedIpk =
    totalCombinedSks > 0 ? (basePoints + simPoints) / totalCombinedSks : 0;
  const projectedSksLulus = baseSksLulus + simSks;
  const projectedSisa = Math.max(0, targetSks - projectedSksLulus);
  const avgPredictedIps = simSks > 0 ? simPoints / simSks : 0;

  return {
    hasSimCourses: simList.length > 0,
    baseIpk: ov.hasData ? Number(ov.ipkLulus || 0) : 0,
    baseSksLulus,
    targetSks,
    simCount: simList.length,
    simSks,
    simPoints,
    avgPredictedIps,
    projectedIpk,
    projectedSksLulus,
    projectedSisa,
  };
}

async function promoteSimCoursesToTranscript() {
  const checkbox = document.getElementById("simSiakadConfirmedCheckbox");
  if (!checkbox || !checkbox.checked) {
    showToast(
      "Centang dulu 'Nilai ini udah keluar di SIAKAD' sebelum menjadikan nilai asli.",
      "error",
    );
    return;
  }

  const simList = ensureSimCoursesState();
  if (simList.length === 0) {
    showToast("Belum ada MK simulasi untuk dipindahkan.", "info");
    return;
  }

  let movedCount = 0;
  for (const item of simList) {
    const payload = {
      id: "",
      semester: normalizeSimSemester(item.semester),
      code: "",
      name: item.name,
      sks: Number(item.sks || 3),
      grade: normalizeClientGrade(item.predictedGrade),
    };

    try {
      const serverData = await callApi("save_course", payload);
      if (serverData && serverData.student) {
        applyWorkspacePayload(serverData);
      } else {
        appState.courses = [
          ...(appState.courses || []),
          { ...payload, id: Date.now() + movedCount + 1 },
        ];
      }
    } catch (_apiErr) {
      appState.courses = [
        ...(appState.courses || []),
        { ...payload, id: Date.now() + movedCount + 1 },
      ];
    }
    movedCount += 1;
  }

  appState.simCourses = [];
  appState.editingSimCourseId = null;
  saveSimCoursesToStorage([]);
  if (checkbox) checkbox.checked = false;

  updateChromeUi();
  await renderCurrentView();
  showToast(
    `${movedCount} MK simulasi berhasil masuk ke Transkrip sebagai nilai asli.`,
    "success",
  );
}

function handleSimSem7FormSubmit(event) {
  event.preventDefault();
  const semInput = document.getElementById("simCourseSemInput");
  const nameInput = document.getElementById("simCourseNameInput");
  const sksInput = document.getElementById("simCourseSksInput");
  const gradeSelect = document.getElementById("simCourseGradeInput");

  const sem = normalizeSimSemester(semInput?.value || getDefaultSimSemester());
  const name = String(nameInput?.value || "").trim();
  const sks = Number(sksInput?.value || 3);
  const grade = normalizeClientGrade(gradeSelect?.value || "B+");

  if (!name) {
    showToast("Nama MK simulasi wajib diisi.", "error");
    nameInput?.focus();
    return;
  }

  addSimCourse(name, sks, grade, sem);
  if (nameInput) {
    nameInput.value = "";
    nameInput.focus();
  }
}

function renderSimSem7PanelHtml() {
  const simList = ensureSimCoursesState();
  const proj = getSimSem7Projection();
  const gradeChoices = ["A", "A-", "B+", "B", "C+", "C", "D", "E"];
  const defaultSem = getDefaultSimSemester();

  const rowsHtml =
    simList.length === 0
      ? `<div class="rounded-2xl bg-amber-100/50 border border-amber-200/80 p-4 text-center space-y-1">
           <p class="text-xs font-extrabold text-amber-950">Belum ada MK simulasi</p>
           <p class="text-[11px] text-amber-900/80 leading-relaxed">Pilih atau ketik semester berapa pun (misal Sem 2, 3, 5, atau 7), isi nama MK, SKS, dan prediksi nilai. Tidak akan masuk ke Transkrip asli.</p>
         </div>`
      : `<div class="space-y-3">
           ${simList
             .map((c) => {
               const isEditing =
                 Number(appState.editingSimCourseId) === Number(c.id);
               if (isEditing) {
                 return `
                   <div class="rounded-2xl bg-white border-2 border-amber-400 p-3.5 space-y-3">
                     <div class="flex items-center justify-between gap-2">
                       <span class="text-[10px] font-extrabold uppercase tracking-wider text-amber-900">Edit MK Simulasi</span>
                       <div class="flex items-center gap-1.5">
                         <button
                           type="button"
                           onclick="saveInlineSimCourseEdit(${c.id})"
                           class="flutter-tap px-2.5 py-1 rounded-lg bg-emeraldDark hover:bg-emerald-950 text-white text-[11px] font-extrabold cursor-pointer"
                         >Simpan Edit</button>
                         <button
                           type="button"
                           onclick="cancelEditSimCourse()"
                           class="flutter-tap px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
                         >Batal</button>
                       </div>
                     </div>

                     <div class="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                       <div class="sm:col-span-2">
                         <label for="editSimSem_${c.id}" class="block text-[10px] font-bold text-slate-600 mb-1">Semester</label>
                         <input
                           id="editSimSem_${c.id}"
                           type="number"
                           min="1"
                           max="14"
                           value="${Number(c.semester || 1)}"
                           class="w-full px-2.5 py-2 rounded-xl bg-amber-50/40 border border-amber-300 text-xs font-extrabold text-slate-900 tabular-nums"
                         />
                       </div>

                       <div class="sm:col-span-5">
                         <label for="editSimName_${c.id}" class="block text-[10px] font-bold text-slate-600 mb-1">Nama Mata Kuliah</label>
                         <input
                           id="editSimName_${c.id}"
                           type="text"
                           value="${escapeHtml(c.name)}"
                           class="w-full px-2.5 py-2 rounded-xl bg-amber-50/40 border border-amber-300 text-xs font-semibold text-slate-900"
                         />
                       </div>

                       <div class="sm:col-span-2">
                         <label for="editSimSks_${c.id}" class="block text-[10px] font-bold text-slate-600 mb-1">SKS</label>
                         <input
                           id="editSimSks_${c.id}"
                           type="number"
                           min="1"
                           max="24"
                           value="${Number(c.sks || 3)}"
                           class="w-full px-2.5 py-2 rounded-xl bg-amber-50/40 border border-amber-300 text-xs font-bold text-slate-900 tabular-nums"
                         />
                       </div>

                       <div class="sm:col-span-3">
                         <label for="editSimGrade_${c.id}" class="block text-[10px] font-bold text-slate-600 mb-1">Prediksi Nilai</label>
                         <select
                           id="editSimGrade_${c.id}"
                           class="w-full px-2.5 py-2 rounded-xl bg-amber-50/40 border border-amber-300 text-xs font-extrabold text-slate-900"
                         >
                           ${gradeChoices
                             .map(
                               (g) =>
                                 `<option value="${g}" ${g === c.predictedGrade ? "selected" : ""}>${g} (${getGradePoint(g).toFixed(1)})</option>`,
                             )
                             .join("")}
                         </select>
                       </div>
                     </div>
                   </div>
                 `;
               }

               const pt = getGradePoint(c.predictedGrade);
               const linePts = (pt * Number(c.sks || 0)).toFixed(1);
               return `
                 <div class="rounded-2xl bg-white/95 border border-amber-200 px-4 py-3 flex items-center justify-between gap-3">
                   <div class="min-w-0 space-y-1">
                     <div class="flex flex-wrap items-center gap-1.5">
                       <span class="px-2 py-0.5 rounded-lg bg-amber-900 text-amber-50 text-[10px] font-extrabold tabular-nums">Sem ${Number(c.semester || 1)}</span>
                       <span class="px-2 py-0.5 rounded-lg bg-amber-100 text-amber-950 text-[10px] font-extrabold tabular-nums">Prediksi ${escapeHtml(c.predictedGrade)}</span>
                       <span class="text-[11px] font-bold text-slate-600 tabular-nums">${Number(c.sks || 0)} SKS · ${linePts} poin</span>
                     </div>
                     <p class="text-xs sm:text-sm font-extrabold text-slate-900 leading-snug break-words">${escapeHtml(c.name)}</p>
                   </div>
                   <div class="flex items-center gap-1.5 shrink-0">
                     <button
                       type="button"
                       onclick="startEditSimCourse(${c.id})"
                       title="Edit semester, MK, SKS, atau prediksi nilai"
                       class="flutter-tap px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-950 border border-amber-200 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                     >
                       <i data-lucide="pencil" class="w-3 h-3"></i>
                       <span>Edit</span>
                     </button>
                     <button
                       type="button"
                       onclick="removeSimCourse(${c.id})"
                       title="Hapus MK simulasi"
                       class="flutter-tap p-1.5 rounded-xl hover:bg-rose-50 text-slate-500 hover:text-rose-600 cursor-pointer"
                     >
                       <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                     </button>
                   </div>
                 </div>
               `;
             })
             .join("")}
         </div>`;

  const projIpkText = proj.hasSimCourses
    ? appState.hideGpa
      ? "•••"
      : proj.projectedIpk.toFixed(2)
    : "-";
  const baseIpkText = appState.hideGpa ? "•••" : proj.baseIpk.toFixed(2);
  const summarySentence = proj.hasSimCourses
    ? `Kalau prediksi kamu bener, IPK kamu ${
        proj.projectedIpk >= proj.baseIpk ? "naik dari" : "berubah dari"
      } <b>${baseIpkText} → ${projIpkText}</b>, SKS Lulus jadi <b>${proj.projectedSksLulus} / ${proj.targetSks}</b>, Sisa tinggal <b>${proj.projectedSisa} SKS</b>.`
    : `Tambahkan MK simulasi di atas (bisa pilih semester berapa saja) untuk melihat proyeksi IPK, SKS lulus, dan sisa SKS tanpa mengubah transkrip asli.`;

  return `
    <section
      id="simSem7Card"
      class="w-full rounded-3xl bg-amber-50/90 border border-amber-200 p-4 sm:p-5 space-y-4"
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-2">
          <span class="px-2.5 py-1 rounded-full bg-amber-900 text-amber-50 text-[10px] font-extrabold uppercase tracking-wider">
            SIMULASI - Bukan Nilai Asli
          </span>
          <h3 class="text-sm font-extrabold text-amber-950">
            Simulasi Mata Kuliah &amp; Prediksi Nilai (Bebas Pilih Semester)
          </h3>
        </div>
        ${
          simList.length > 0
            ? `<button
                 type="button"
                 onclick="clearSimCourses()"
                 class="flutter-tap px-2.5 py-1 rounded-xl bg-white/90 hover:bg-rose-50 text-slate-600 hover:text-rose-700 border border-amber-200 text-[11px] font-extrabold cursor-pointer"
               >Reset Simulasi</button>`
            : ""
        }
      </div>

      <form
        id="simSem7Form"
        onsubmit="handleSimSem7FormSubmit(event)"
        class="grid grid-cols-1 sm:grid-cols-12 gap-2.5"
      >
        <div class="sm:col-span-2">
          <label for="simCourseSemInput" class="block text-[11px] font-bold text-amber-950 mb-1">
            Semester
          </label>
          <input
            id="simCourseSemInput"
            type="number"
            min="1"
            max="14"
            value="${defaultSem}"
            class="w-full px-2.5 py-2 rounded-xl bg-white border border-amber-200 text-xs font-extrabold text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-500/40"
          />
        </div>

        <div class="sm:col-span-5">
          <label for="simCourseNameInput" class="block text-[11px] font-bold text-amber-950 mb-1">
            Nama Mata Kuliah
          </label>
          <input
            id="simCourseNameInput"
            type="text"
            placeholder="Contoh: Pemrograman Web"
            class="w-full px-3 py-2 rounded-xl bg-white border border-amber-200 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/40"
          />
        </div>

        <div class="sm:col-span-1">
          <label for="simCourseSksInput" class="block text-[11px] font-bold text-amber-950 mb-1">
            SKS
          </label>
          <input
            id="simCourseSksInput"
            type="number"
            min="1"
            max="24"
            value="3"
            class="w-full px-2 py-2 rounded-xl bg-white border border-amber-200 text-xs font-bold text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-500/40"
          />
        </div>

        <div class="sm:col-span-2">
          <label for="simCourseGradeInput" class="block text-[11px] font-bold text-amber-950 mb-1">
            Prediksi
          </label>
          <select
            id="simCourseGradeInput"
            class="w-full px-2 py-2 rounded-xl bg-white border border-amber-200 text-xs font-extrabold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/40"
          >
            ${gradeChoices
              .map(
                (g, idx) =>
                  `<option value="${g}" ${idx === 2 ? "selected" : ""}>${g} (${getGradePoint(g).toFixed(1)})</option>`,
              )
              .join("")}
          </select>
        </div>

        <div class="sm:col-span-2 flex items-end">
          <button
            type="submit"
            class="flutter-tap w-full py-2 px-3 rounded-xl bg-amber-900 hover:bg-amber-950 text-white text-xs font-extrabold flex items-center justify-center gap-1 cursor-pointer"
          >
            <i data-lucide="plus" class="w-3.5 h-3.5"></i>
            <span>Tambah</span>
          </button>
        </div>
      </form>

      ${rowsHtml}

      <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div class="rounded-2xl bg-white/95 border border-amber-200 p-3">
          <p class="text-[10px] font-bold text-amber-900/80">Proyeksi IPK Lulus</p>
          <p id="simProjectedIpkValue" class="text-base font-extrabold text-amber-950 tabular-nums mt-0.5">
            ${projIpkText}
          </p>
          <p class="text-[10px] text-slate-500 tabular-nums mt-0.5">
            Poin Simulasi: ${proj.simPoints.toFixed(1)} (${proj.simSks} SKS)
          </p>
        </div>

        <div class="rounded-2xl bg-white/95 border border-amber-200 p-3">
          <p class="text-[10px] font-bold text-amber-900/80">Proyeksi SKS Lulus</p>
          <p id="simProjectedSksValue" class="text-base font-extrabold text-amber-950 tabular-nums mt-0.5">
            ${proj.hasSimCourses ? `${proj.projectedSksLulus} / ${proj.targetSks} SKS` : `${proj.baseSksLulus} / ${proj.targetSks} SKS`}
          </p>
          <p class="text-[10px] text-slate-500 tabular-nums mt-0.5">
            Transkrip asli: ${proj.baseSksLulus} SKS
          </p>
        </div>

        <div class="rounded-2xl bg-white/95 border border-amber-200 p-3">
          <p class="text-[10px] font-bold text-amber-900/80">Proyeksi Sisa</p>
          <p id="simProjectedRemValue" class="text-base font-extrabold text-amber-950 tabular-nums mt-0.5">
            ${proj.projectedSisa} SKS lagi
          </p>
          <p class="text-[10px] text-slate-500 tabular-nums mt-0.5">
            Target lulus: ${proj.targetSks} SKS
          </p>
        </div>
      </div>

      <div class="rounded-2xl bg-white/90 border border-amber-200 p-3 text-xs text-slate-800 leading-relaxed">
        ${summarySentence}
      </div>

      <div class="pt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-amber-200/80">
        <label class="inline-flex items-center gap-2 text-xs font-bold text-amber-950 cursor-pointer select-none">
          <input
            id="simSiakadConfirmedCheckbox"
            type="checkbox"
            onchange="syncSimPromoteButtonState()"
            class="w-4 h-4 rounded border-amber-400 text-emeraldDark focus:ring-emeraldDark cursor-pointer"
          />
          <span>Nilai ini udah keluar di SIAKAD</span>
        </label>

        <button
          id="simPromoteToRealBtn"
          type="button"
          disabled
          onclick="promoteSimCoursesToTranscript()"
          class="flutter-tap px-4 py-2 rounded-xl bg-emeraldDark disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed hover:bg-emerald-950 text-white text-xs font-extrabold cursor-pointer transition-colors"
        >
          Jadikan Nilai Asli
        </button>
      </div>
    </section>
  `;
}

function syncSimPromoteButtonState() {
  const checkbox = document.getElementById("simSiakadConfirmedCheckbox");
  const btn = document.getElementById("simPromoteToRealBtn");
  const simList = ensureSimCoursesState();
  if (!btn) return;
  btn.disabled = !(checkbox && checkbox.checked && simList.length > 0);
}

function renderSimSem7() {
  ensureSimCoursesState();
  const customSlot = document.getElementById("simSem7Container");
  if (customSlot) {
    customSlot.innerHTML = renderSimSem7PanelHtml();
  } else if (appState.activePage === "target") {
    const viewContainer = document.getElementById("viewContainer");
    if (viewContainer) {
      let autoSlot = document.getElementById("simSem7AutoSlot");
      if (!autoSlot) {
        autoSlot = document.createElement("div");
        autoSlot.id = "simSem7AutoSlot";
        autoSlot.className = "mt-5";
        viewContainer.appendChild(autoSlot);
      }
      autoSlot.innerHTML = renderSimSem7PanelHtml();
    }
  }
  syncSimPromoteButtonState();
  refreshLucideIcons();
}

// === FITUR #1: EXPORT & IMPORT BACKUP DATA (JSON) ===
function buildWorkspaceBackupPayload() {
  return {
    app: "StudiKHS",
    version: 1,
    exported_at: new Date().toISOString(),
    gradeMode: getGradeDonutMode(),
    retakeConfirmations: appState.retakeConfirmations || {},
    simCourses: ensureSimCoursesState(),
    student: {
      ...(appState.student || {}),
      student_name: String(appState.student?.student_name || "").trim(),
      target_sks: Math.max(1, Number(appState.student?.target_sks || 144)),
    },
    courses: Array.isArray(appState.courses) ? appState.courses : [],
    reflections:
      appState.reflections && typeof appState.reflections === "object"
        ? appState.reflections
        : {},
  };
}

function exportWorkspaceBackup() {
  try {
    const payload = buildWorkspaceBackupPayload();
    const safeName =
      String(payload.student?.student_name || "mahasiswa")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "mahasiswa";
    const dateStamp = new Date().toISOString().slice(0, 10);
    const filename = `studikhs-backup-${safeName}-${dateStamp}.json`;

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    showToast(
      `Backup tersimpan (${payload.courses.length} MK): ${filename}`,
      "success",
    );
  } catch (err) {
    showToast(
      `Gagal export backup: ${err?.message || "Terjadi kesalahan"}`,
      "error",
    );
  }
}

function ensureBackupFileInput() {
  let input = document.getElementById("studikhsBackupFileInput");
  if (!input) {
    input = document.createElement("input");
    input.type = "file";
    input.id = "studikhsBackupFileInput";
    input.accept = ".json,application/json";
    input.className = "hidden";
    input.addEventListener("change", handleImportWorkspaceFile);
    document.body.appendChild(input);
  }
  return input;
}

function triggerImportWorkspaceBackup() {
  const input = ensureBackupFileInput();
  input.value = "";
  input.click();
}

function normalizeImportedCourses(rawCourses) {
  if (!Array.isArray(rawCourses)) return [];
  return rawCourses
    .map((c, idx) => ({
      id: Number(c?.id || idx + 1),
      semester: Math.max(1, Number(c?.semester || 1)),
      code: String(c?.code || "").trim(),
      name: String(c?.name || "").trim(),
      sks: Math.max(0, Number(c?.sks || 0)),
      grade: normalizeClientGrade(c?.grade || "B"),
    }))
    .filter((c) => c.name.length > 0);
}

async function handleImportWorkspaceFile(event) {
  const file = event?.target?.files?.[0];
  if (!file) return;

  try {
    const rawText = await file.text();
    const parsed = JSON.parse(rawText);

    const hasCoursesArray = Array.isArray(parsed?.courses);
    const hasStudentObj = parsed?.student && typeof parsed.student === "object";
    if (!hasCoursesArray && !hasStudentObj) {
      throw new Error("Format file backup tidak dikenali.");
    }

    const importedCourses = normalizeImportedCourses(parsed.courses || []);
    const importedStudent = {
      ...(appState.student || {}),
      ...(parsed.student || {}),
      student_name: String(
        parsed.student?.student_name ?? appState.student?.student_name ?? "",
      ).trim(),
      target_sks: Math.max(
        1,
        Number(
          parsed.student?.target_sks ?? appState.student?.target_sks ?? 144,
        ),
      ),
    };
    const importedReflections =
      parsed.reflections && typeof parsed.reflections === "object"
        ? parsed.reflections
        : {};

    if (Array.isArray(parsed.simCourses)) {
      appState.simCourses = parsed.simCourses
        .map((c, idx) => normalizeSimCourseItem(c, idx))
        .filter((c) => c.name.length > 0);
      appState.editingSimCourseId = null;
      saveSimCoursesToStorage(appState.simCourses);
    }

    if (
      parsed.retakeConfirmations &&
      typeof parsed.retakeConfirmations === "object"
    ) {
      appState.retakeConfirmations = parsed.retakeConfirmations;
      try {
        localStorage.setItem(
          "retakeConfirmations",
          JSON.stringify(appState.retakeConfirmations),
        );
      } catch (e) {}
    }

    if (parsed.gradeMode === "raw" || parsed.gradeMode === "effective") {
      setGradeDonutMode(parsed.gradeMode);
    }

    try {
      const serverData = await callApi("import_backup", {
        student: importedStudent,
        courses: importedCourses,
        reflections: importedReflections,
        retakeConfirmations: appState.retakeConfirmations || {},
      });
      if (serverData && serverData.student) {
        applyWorkspacePayload(serverData);
      } else {
        applyWorkspacePayload({
          student: importedStudent,
          courses: importedCourses,
          reflections: importedReflections,
        });
      }
    } catch (_apiErr) {
      applyWorkspacePayload({
        student: importedStudent,
        courses: importedCourses,
        reflections: importedReflections,
      });
    }

    updateChromeUi();
    await renderCurrentView();
    showToast(
      `Data berhasil di-restore (${importedCourses.length} MK).`,
      "success",
    );
  } catch (err) {
    showToast(
      `Gagal import backup: ${err?.message || "File JSON tidak valid"}`,
      "error",
    );
  } finally {
    if (event?.target) event.target.value = "";
  }
}

function logoutAccount() {
  setSavedAccessCode("");
  localStorage.removeItem(STORAGE_KEYS.ACTIVE_PAGE);
  window.location.replace("login.html");
}

function applyWorkspacePayload(data) {
  if (!data || !data.student) return;
  appState.student = {
    ...appState.student,
    ...data.student,
    student_name: String(data.student.student_name ?? "").trim(),
    target_sks: Number(data.student.target_sks || 144),
  };
  appState.courses = Array.isArray(data.courses) ? data.courses : [];
  appState.reflections =
    data.reflections && typeof data.reflections === "object"
      ? data.reflections
      : {};
  ensureSimCoursesState();

  appState.activeSemester = getLatestTranscriptSemester(
    appState.courses,
    appState.student,
  );

  appState.retakeDrafts = {};
  let savedConfirmations = {};
  try {
    savedConfirmations = JSON.parse(
      localStorage.getItem("retakeConfirmations") || "{}",
    );
  } catch (e) {
    savedConfirmations = {};
  }
  const rawConfirmations = {
    ...savedConfirmations,
    ...(appState.retakeConfirmations || {}),
  };
  const validPairKeys = new Set();
  appState.courses.forEach((c) => {
    if (!isLowAttentionGrade(c.grade)) return;
    findRetakeCandidates(c, appState.courses).forEach((cand) => {
      validPairKeys.add(getRetakePairKey(c, cand));
    });
  });
  const cleanedConfirmations = {};
  Object.entries(rawConfirmations).forEach(([key, val]) => {
    if (validPairKeys.has(key) && typeof val === "boolean")
      cleanedConfirmations[key] = val;
  });
  appState.retakeConfirmations = cleanedConfirmations;
}

function updateChromeUi() {
  const name = String(appState.student.student_name || "").trim();
  const sem =
    getLatestTranscriptSemester(appState.courses, appState.student) ||
    appState.activeSemester ||
    1;
  appState.activeSemester = sem;

  const targetSks = Number(appState.student.target_sks || 144);
  const ov = getAcademicOverview();
  const lowCount = ov.hasData
    ? ov.activeAttentionCourses.length
    : getAttentionCourses().length;
  const cum = getCumulativeSummary();
  const greetingHeading = document.getElementById("greetingHeading");
  const sideStudentName = document.getElementById("sideStudentName");
  const sideStudentMeta =
    document.getElementById("sideStudentMeta") ||
    document.getElementById("sideStudentSubtitle") ||
    document.getElementById("sideStorageLabel");
  const sideSemBadge = document.getElementById("sideSemBadge");
  const topSemBadge = document.getElementById("topSemBadge");
  const sideAlertCount = document.getElementById("sideAlertCount");
  const oneLineSummary = document.getElementById("oneLineSummary");
  const summaryGpaValue = document.getElementById("summaryGpaValue");
  const summarySksValue = document.getElementById("summarySksValue");
  const summaryAttentionBadge = document.getElementById(
    "summaryAttentionBadge",
  );
  const targetSksHeaderValue = document.getElementById("targetSksHeaderValue");
  if (greetingHeading)
    greetingHeading.textContent = name ? `Halo, ${name}!` : "Halo!";
  if (sideStudentName)
    sideStudentName.textContent = name || "Isi nama di profil";
  if (sideStudentMeta)
    sideStudentMeta.textContent = getStudentIdentitySubtitle(appState.student);
  if (sideSemBadge) sideSemBadge.textContent = `Sem. ${sem}`;
  if (topSemBadge) topSemBadge.textContent = `Sem. ${sem}`;
  if (sideAlertCount) sideAlertCount.textContent = String(lowCount);
  if (targetSksHeaderValue)
    targetSksHeaderValue.textContent = `${targetSks} SKS`;
  if (oneLineSummary) {
    const ipkText = ov.hasData
      ? appState.hideGpa
        ? "•••"
        : ov.ipkLulus.toFixed(2)
      : formatGpaValue(cum.gpa, cum.hasData);
    const sksText = ov.hasData
      ? `${ov.sksLulus}/${targetSks} SKS`
      : `${cum.sks}/${targetSks} SKS`;
    if (summaryGpaValue) summaryGpaValue.textContent = ipkText;
    if (summarySksValue) summarySksValue.textContent = sksText;
    if (summaryAttentionBadge) {
      summaryAttentionBadge.textContent =
        lowCount > 0
          ? `${lowCount} MK perlu perhatian`
          : "Tidak ada MK perlu perhatian";
      summaryAttentionBadge.dataset.state = lowCount > 0 ? "warning" : "clear";
    }
  }
  [
    "sidePlanCard",
    "topPlanPill",
    "topProBtn",
    "sideProBtnLabel",
    "topProBtnText",
  ].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.classList.add("hidden");
  });
  document.querySelectorAll(".nav-btn").forEach((btn) => {
    const isActive = btn.dataset.nav === appState.activePage;
    btn.classList.toggle("bg-emeraldDark", isActive);
    btn.classList.toggle("text-white", isActive);
    btn.classList.toggle("text-slate-600", !isActive);
  });
  refreshLucideIcons();
}

function recalculateHomeSem7Simulation() {
  const ov = getAcademicOverview();
  const sksInput = document.getElementById("homeSim7SksInput");
  const ipsInput = document.getElementById("homeSim7IpsInput");
  const sksLabel = document.getElementById("homeSim7SksValue");
  const ipsLabel = document.getElementById("homeSim7IpsValue");
  const resultEl = document.getElementById("homeSim7ProjectedGpa");
  const simSks = Math.max(1, Number(sksInput?.value || 18));
  const simIps = Math.max(0, Math.min(4, Number(ipsInput?.value || 3.5)));
  if (sksLabel) sksLabel.textContent = `${simSks} SKS`;
  if (ipsLabel) ipsLabel.textContent = simIps.toFixed(2);
  if (!resultEl) return;
  if (!ov.hasData) {
    resultEl.textContent = "-";
    return;
  }
  const projectedIpkLulus =
    (ov.totalPoints + simIps * simSks) / (ov.sksLulus + simSks);
  resultEl.textContent = appState.hideGpa
    ? "•••"
    : projectedIpkLulus.toFixed(2);
}

// Mode Donut: "effective" (Nilai Efektif) atau "raw" (Nilai Mentah)
function getGradeDonutMode() {
  if (appState.gradeMode === "raw" || appState.gradeDonutMode === "raw") {
    return "raw";
  }
  return "effective";
}

function setGradeDonutMode(mode) {
  const normalized = mode === "raw" ? "raw" : "effective";
  appState.gradeMode = normalized;
  appState.gradeDonutMode = normalized;
  if (appState.activePage === "home") renderHomeView();
}

// Gaya Tren IPS per Semester: Bar Card + Ringkasan Status ala KIP-K
function renderSemesterTrendBarCard(sems = [], ov = null) {
  const targetLine = Math.max(
    2.0,
    Math.min(
      4.0,
      Number(document.getElementById("targetCpaInput")?.value || 3.0),
    ),
  );
  const targetMarkerPct = Math.max(
    0,
    Math.min(100, Math.round((targetLine / 4) * 100)),
  );

  const currentIpk = ov?.hasData ? Number(ov.ipkLulus || 0) : 0;
  const hasFail = Number(ov?.sksGagal || 0) > 0;
  const belowTarget = ov?.hasData && currentIpk < targetLine;

  let kipStatusLabel = "Belum Ada Data";
  let kipStatusBadgeClass = "bg-slate-100 text-slate-600";
  let kipStatusNote =
    "Tambahkan data KHS untuk memantau tren IPS dan status akademik.";

  if (ov?.hasData) {
    if (hasFail || belowTarget) {
      kipStatusLabel = "Perlu Perhatian";
      kipStatusBadgeClass = "bg-amber-100 text-amber-900";
      kipStatusNote = hasFail
        ? `IPK Lulus saat ini ${appState.hideGpa ? "•••" : currentIpk.toFixed(2)}, namun masih ada ${ov.sksGagal} SKS nilai E yang belum diulang.`
        : `IPK Lulus (${appState.hideGpa ? "•••" : currentIpk.toFixed(2)}) masih di bawah batas target ${targetLine.toFixed(2)}.`;
    } else {
      kipStatusLabel = "Memenuhi Ambang Target";
      kipStatusBadgeClass = "bg-sageSoft text-emeraldDark";
      kipStatusNote = `IPK Lulus (${appState.hideGpa ? "•••" : currentIpk.toFixed(2)}) memenuhi ambang batas target (${targetLine.toFixed(2)}) dan siap dipertahankan.`;
    }
  }

  const cardsHtml = sems
    .map((s, idx) => {
      const info = getSemesterSummary(s);
      const gpaNum = Number(info.gpa || 0);
      const fillPct = info.hasData
        ? Math.max(8, Math.min(100, Math.round((gpaNum / 4) * 100)))
        : 0;
      const isSelected = Number(s) === Number(appState.activeSemester);

      const prevSem = idx > 0 ? sems[idx - 1] : null;
      const prevInfo = prevSem ? getSemesterSummary(prevSem) : null;
      let deltaHtml = `<span class="text-[10px] font-bold text-slate-400 tabular-nums">—</span>`;
      if (info.hasData && prevInfo?.hasData) {
        const diff = gpaNum - Number(prevInfo.gpa || 0);
        const sign = diff > 0 ? "+" : "";
        const tone =
          diff > 0
            ? "text-emeraldDark bg-sageSoft"
            : diff < 0
              ? "text-amber-900 bg-amber-100"
              : "text-slate-600 bg-slate-100";
        deltaHtml = `<span class="px-1.5 py-0.5 rounded-md text-[10px] font-extrabold tabular-nums ${tone}">${sign}${diff.toFixed(2)}</span>`;
      }

      let barColorClass = "bg-slate-200";
      if (info.hasData) {
        if (isSelected) barColorClass = "bg-emeraldDark";
        else if (gpaNum >= targetLine) barColorClass = "bg-emeraldLeaf";
        else barColorClass = "bg-amber-400";
      }

      let semBadgeText = "Kosong";
      let semBadgeClass = "bg-slate-100 text-slate-500";
      if (info.hasData) {
        if (gpaNum >= targetLine) {
          semBadgeText = "Aman";
          semBadgeClass = "bg-sageSoft text-emeraldDark";
        } else {
          semBadgeText = "Di Bawah Target";
          semBadgeClass = "bg-amber-100 text-amber-900";
        }
      }

      const ipsText = info.hasData
        ? appState.hideGpa
          ? "IPS •••"
          : `IPS ${formatGpaValue(info.gpa, true)}`
        : "IPS -";

      return `
        <button
          type="button"
          onclick="selectActiveSemester(${s})"
          class="w-full text-left rounded-2xl p-3 border transition-all cursor-pointer ${
            isSelected
              ? "bg-sageCanvas border-emeraldDark/40 ring-1 ring-emeraldDark/20"
              : "bg-paper border-slate-200/80 hover:border-emeraldDark/25 hover:bg-sageCanvas/50"
          }"
        >
          <div class="flex items-center justify-between gap-2 mb-2">
            <div class="flex items-center gap-2 min-w-0">
              <span class="px-2 py-0.5 rounded-lg text-[11px] font-extrabold tabular-nums ${
                isSelected
                  ? "bg-emeraldDark text-white"
                  : "bg-sageSoft text-emeraldDark"
              }">Sem ${s}</span>
              <span class="text-[11px] font-bold text-slate-500 tabular-nums">
                ${info.hasData ? `${info.sks} SKS` : "Belum ada MK"}
              </span>
            </div>

            <div class="flex items-center gap-1.5 shrink-0">
              ${deltaHtml}
              <span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold ${semBadgeClass}">${semBadgeText}</span>
              <span class="text-xs sm:text-sm font-extrabold tabular-nums ${
                isSelected ? "text-emeraldDark" : "text-slate-900"
              }">${ipsText}</span>
            </div>
          </div>

          <div class="relative h-2.5 w-full rounded-full bg-sageCanvas overflow-hidden border border-emerald-950/5">
            <div
              class="h-full rounded-full transition-all duration-300 ${barColorClass}"
              style="width: ${fillPct}%"
            ></div>
            <div
              class="pointer-events-none absolute inset-y-0 w-0.5 bg-emeraldDark/45"
              style="left: ${targetMarkerPct}%"
              title="Batas Target ${targetLine.toFixed(2)}"
            ></div>
          </div>
        </button>
      `;
    })
    .join("");

  return `
    <div class="space-y-3">
      <div class="rounded-2xl bg-sageCanvas/85 border border-emerald-950/10 p-3.5 space-y-2.5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <span class="text-[10px] font-extrabold uppercase tracking-wider text-emeraldDark">Status Evaluasi KIP-K &amp; Target</span>
            <span class="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${kipStatusBadgeClass}">${kipStatusLabel}</span>
          </div>
          <span class="text-[11px] font-extrabold text-emeraldDark tabular-nums">
            IPK Lulus: ${ov?.hasData ? (appState.hideGpa ? "•••" : ov.ipkLulus.toFixed(2)) : "-"} / Target ${targetLine.toFixed(2)}
          </span>
        </div>

        <p class="text-xs text-slate-600 leading-relaxed">${kipStatusNote}</p>

        <div class="grid grid-cols-3 gap-2 pt-1 text-center">
          <div class="rounded-xl bg-paper border border-emerald-950/10 px-2.5 py-2">
            <p class="text-[10px] font-bold text-slate-500">SKS Tempuh</p>
            <p class="text-xs font-extrabold text-slate-900 tabular-nums mt-0.5">${ov?.hasData ? `${ov.sksTempuh} SKS` : "-"}</p>
          </div>
          <div class="rounded-xl bg-paper border border-emerald-950/10 px-2.5 py-2">
            <p class="text-[10px] font-bold text-slate-500">SKS Lulus</p>
            <p class="text-xs font-extrabold text-emeraldDark tabular-nums mt-0.5">${ov?.hasData ? `${ov.sksLulus} SKS` : "-"}</p>
          </div>
          <div class="rounded-xl bg-paper border border-emerald-950/10 px-2.5 py-2">
            <p class="text-[10px] font-bold text-slate-500">Sisa Target</p>
            <p class="text-xs font-extrabold text-slate-900 tabular-nums mt-0.5">${ov?.hasData ? `${ov.sisaSks} SKS` : "-"}</p>
          </div>
        </div>
      </div>

      <div class="space-y-2 max-h-80 overflow-y-auto pr-0.5">
        ${cardsHtml}
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[10px] font-bold text-slate-500">
        <span>Angka per kartu = IPS (Indeks Prestasi Semester)</span>
        <div class="flex items-center gap-3">
          <span class="inline-flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-emeraldLeaf"></span>≥ Target</span>
          <span class="inline-flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-amber-400"></span>&lt; Target</span>
          <span class="inline-flex items-center gap-1"><span class="w-2 h-0.5 bg-emeraldDark/60"></span>Garis Target</span>
        </div>
      </div>
    </div>
  `;
}

// Donut Chart untuk Distribusi Huruf Mutu (Nilai Efektif vs Nilai Mentah)
function renderGradeDonutChart(
  counts = {},
  totalCourses = 0,
  meta = { mode: "effective", fixedECount: 0, activeECount: 0 },
) {
  const radius = 40;
  const circumference = 2 * Math.PI * radius;
  const isEffectiveMode = meta.mode !== "raw";
  const fixedECount = Number(meta.fixedECount || 0);
  const activeECount = Number(counts["E"] || 0);

  const toggleHtml = `
    <div class="flex items-center justify-between gap-2">
      <span class="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">Mode Sebaran</span>
      <div class="inline-flex rounded-xl bg-sageCanvas p-0.5 border border-emerald-950/10 shrink-0">
        <button
          type="button"
          onclick="setGradeDonutMode('effective')"
          class="px-2.5 py-1 rounded-lg text-[10px] font-extrabold transition-all cursor-pointer whitespace-nowrap ${
            isEffectiveMode
              ? "bg-emeraldDark text-white shadow-xs"
              : "text-slate-600 hover:text-emeraldDark"
          }"
        >Nilai Efektif</button>
        <button
          type="button"
          onclick="setGradeDonutMode('raw')"
          class="px-2.5 py-1 rounded-lg text-[10px] font-extrabold transition-all cursor-pointer whitespace-nowrap ${
            !isEffectiveMode
              ? "bg-emeraldDark text-white shadow-xs"
              : "text-slate-600 hover:text-emeraldDark"
          }"
        >Nilai Mentah</button>
      </div>
    </div>
  `;

  if (!hasCourseData() || totalCourses <= 0) {
    const emptyRows = GRADE_ORDER.map(
      (g) => `
      <div class="flex items-center justify-between gap-3 text-xs py-1 px-2 rounded-lg bg-sageCanvas/50">
        <span class="inline-flex items-center gap-2 font-extrabold text-slate-600 whitespace-nowrap">
          <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background-color: ${GRADE_COLORS[g] || "#134E2E"}"></span>
          <span>${g}</span>
        </span>
        <span class="font-bold text-slate-400 tabular-nums whitespace-nowrap">-</span>
      </div>
    `,
    ).join("");

    return `
      <div class="space-y-3">
        ${toggleHtml}
        <div class="grid grid-cols-1 sm:grid-cols-12 items-center gap-4">
          <div class="sm:col-span-5 flex items-center justify-center py-1">
            <div class="relative w-28 h-28 flex items-center justify-center">
              <svg viewBox="0 0 108 108" class="w-28 h-28 -rotate-90">
                <circle cx="54" cy="54" r="${radius}" fill="none" stroke="#E5ECE7" stroke-width="13" />
              </svg>
              <div class="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span class="text-sm font-extrabold text-slate-400 tabular-nums">0 MK</span>
                <span class="text-[9px] font-bold text-slate-400">Kosong</span>
              </div>
            </div>
          </div>
          <div class="sm:col-span-7 grid grid-cols-2 gap-2">
            ${emptyRows}
          </div>
        </div>
      </div>
    `;
  }

  let accumulatedLen = 0;
  const segmentsHtml = GRADE_ORDER.map((g) => {
    const cnt = Number(counts[g] || 0);
    if (cnt <= 0) return "";
    const ratio = cnt / totalCourses;
    const dashLen = Math.max(0, ratio * circumference);
    const dashOffset = -accumulatedLen;
    accumulatedLen += dashLen;
    const color = GRADE_COLORS[g] || "#134E2E";

    return `
      <circle
        cx="54"
        cy="54"
        r="${radius}"
        fill="none"
        stroke="${color}"
        stroke-width="13"
        stroke-dasharray="${dashLen.toFixed(2)} ${circumference.toFixed(2)}"
        stroke-dashoffset="${dashOffset.toFixed(2)}"
        class="transition-all duration-300"
      >
        <title>Huruf ${g} (${isEffectiveMode ? "Efektif" : "Mentah"}): ${cnt} MK (${Math.round(ratio * 100)}%)</title>
      </circle>
    `;
  }).join("");

  const legendRows = GRADE_ORDER.map((g) => {
    const cnt = Number(counts[g] || 0);
    const pct = totalCourses > 0 ? Math.round((cnt / totalCourses) * 100) : 0;
    const color = GRADE_COLORS[g] || "#134E2E";
    return `
      <div class="flex items-center justify-between gap-2 text-[11px] py-1 px-2 rounded-lg bg-sageCanvas/50">
        <span class="inline-flex items-center gap-2 font-extrabold text-slate-800 whitespace-nowrap">
          <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background-color: ${color}"></span>
          <span class="tabular-nums">${g}</span>
        </span>
        <span class="font-bold text-slate-700 tabular-nums whitespace-nowrap">
          ${cnt} MK <span class="text-[10px] text-slate-500">(${pct}%)</span>
        </span>
      </div>
    `;
  }).join("");

  const centerLabel = `${totalCourses} MK`;
  const centerSub = isEffectiveMode ? "Nilai Efektif" : "Nilai Mentah";

  const noteHtml = isEffectiveMode
    ? fixedECount > 0
      ? `✅ <b>${fixedECount} MK E sudah diperbaiki</b> ke nilai pengganti — E aktif tersisa <b>${activeECount} MK</b>.`
      : `Mode <b>Nilai Efektif</b> menampilkan <b>${totalCourses} MK</b> (E aktif: <b>${activeECount} MK</b>).`
    : `Mode <b>Nilai Mentah</b> menampilkan seluruh <b>${totalCourses} baris</b> transkrip (${activeECount} baris E).`;

  return `
    <div class="space-y-3">
      ${toggleHtml}
      <div class="grid grid-cols-1 sm:grid-cols-12 items-center gap-4">
        <div class="sm:col-span-5 flex items-center justify-center py-1">
          <div class="relative w-28 h-28 flex items-center justify-center">
            <svg viewBox="0 0 108 108" class="w-28 h-28 -rotate-90">
              <circle cx="54" cy="54" r="${radius}" fill="none" stroke="#E5ECE7" stroke-width="13" />
              ${segmentsHtml}
            </svg>
            <div class="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-1">
              <span class="text-sm font-extrabold text-slate-900 tabular-nums leading-none">${centerLabel}</span>
              <span class="text-[9px] font-extrabold text-emeraldDark mt-1 leading-tight">${centerSub}</span>
            </div>
          </div>
        </div>
        <div class="sm:col-span-7 grid grid-cols-2 gap-2">
          ${legendRows}
        </div>
      </div>
      <div class="px-3 py-2 rounded-xl bg-sageSoft/70 border border-emerald-900/10 text-[11px] text-slate-700 leading-snug">
        ${noteHtml}
      </div>
    </div>
  `;
}

// Grafik Pertumbuhan IPK Kumulatif per Semester (Narasi Comeback dari titik terendah)
function renderIpkGrowthChart(sems = [], ov = null) {
  const targetLine = Math.max(
    2.0,
    Math.min(
      4.0,
      Number(document.getElementById("targetCpaInput")?.value || 3.0),
    ),
  );

  const allCourses = Array.isArray(appState.courses) ? appState.courses : [];
  const points = [];
  let runningPoints = 0;
  let runningSks = 0;

  sems.forEach((s) => {
    const semNum = Number(s);
    const semCourses = allCourses.filter(
      (c) => Number(c.semester || 1) === semNum,
    );
    semCourses.forEach((c) => {
      const sks = Math.max(0, Number(c.sks || 0));
      const grade = String(c.grade || "").toUpperCase();
      const pt = getGradePoint(grade);
      if (grade !== "E") {
        runningSks += sks;
        runningPoints += pt * sks;
      }
    });

    if (runningSks > 0) {
      points.push({
        sem: semNum,
        ipk: Number((runningPoints / runningSks).toFixed(2)),
        sksLulus: runningSks,
      });
    }
  });

  if (!ov?.hasData || points.length === 0) {
    return `
      <div class="rounded-2xl bg-sageCanvas/75 border border-emerald-950/10 p-4 text-center space-y-1">
        <p class="text-xs font-extrabold text-slate-700">Pertumbuhan IPK Kumulatif Belum Tersedia</p>
        <p class="text-[11px] text-slate-500">Tambahkan data KHS untuk melihat tren IPK per semester.</p>
      </div>
    `;
  }

  const width = 420;
  const height = 142;
  const padLeft = 32;
  const padRight = 14;
  const padTop = 16;
  const padBottom = 22;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const minScale = 2.0;
  const maxScale = 4.0;
  const scaleValue = (val) => {
    const clamped = Math.max(
      minScale,
      Math.min(maxScale, Number(val || minScale)),
    );
    const ratio = (clamped - minScale) / (maxScale - minScale);
    return padTop + plotH - ratio * plotH;
  };

  const coords = points.map((pt, idx) => {
    const x =
      points.length === 1
        ? padLeft + plotW / 2
        : padLeft + (idx / (points.length - 1)) * plotW;
    const y = scaleValue(pt.ipk);
    return { ...pt, x, y };
  });

  const linePath = coords
    .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");

  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
      : "";

  const targetY = scaleValue(targetLine);
  const firstPt = coords[0];
  const lastPt = coords[coords.length - 1];
  const lowestPt = coords.reduce(
    (min, p) => (p.ipk < min.ipk ? p : min),
    coords[0],
  );
  const recoveryDiff = Number((lastPt.ipk - lowestPt.ipk).toFixed(2));
  const overallDiff = Number((lastPt.ipk - firstPt.ipk).toFixed(2));
  const recoverySign = recoveryDiff >= 0 ? "+" : "";
  const overallSign = overallDiff >= 0 ? "+" : "";

  const yTicks = [4.0, 3.5, 3.0, 2.5, 2.0]
    .map((tick) => {
      const y = scaleValue(tick);
      return `
      <line x1="${padLeft}" y1="${y.toFixed(1)}" x2="${width - padRight}" y2="${y.toFixed(1)}" stroke="#DCE5DF" stroke-width="1" stroke-dasharray="2 3" />
      <text x="${padLeft - 6}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-size="9" font-weight="700" fill="#64748B">${tick.toFixed(1)}</text>
    `;
    })
    .join("");

  const dotsAndLabels = coords
    .map((p) => {
      const isActive = Number(p.sem) === Number(appState.activeSemester);
      const isLowest = Number(p.sem) === Number(lowestPt.sem);
      const labelStr = appState.hideGpa ? "•••" : p.ipk.toFixed(2);
      const dotFill = isActive ? "#134E2E" : isLowest ? "#D97706" : "#2E7D52";
      return `
        <g class="cursor-pointer" onclick="selectActiveSemester(${p.sem})">
          <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${isActive ? 5.5 : 4}" fill="${dotFill}" stroke="#FFFFFF" stroke-width="2" />
          <text x="${p.x.toFixed(1)}" y="${Math.max(10, p.y - 7).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="800" fill="${isActive ? "#134E2E" : "#1E293B"}">${labelStr}</text>
          <text x="${p.x.toFixed(1)}" y="${height - 5}" text-anchor="middle" font-size="9" font-weight="800" fill="${isActive ? "#134E2E" : "#64748B"}">S${p.sem}</text>
        </g>
      `;
    })
    .join("");

  const comebackNoteHtml = appState.hideGpa
    ? "Lintasan IPK kumulatif per semester beserta titik pemulihan dari posisi terendah."
    : recoveryDiff > 0
      ? `Sempat menyentuh titik terendah di <b>S${lowestPt.sem} (${lowestPt.ipk.toFixed(2)})</b>, lalu bangkit ke <b>${lastPt.ipk.toFixed(2)}</b> di <b>S${lastPt.sem}</b> — ini <b>comeback</b>.`
      : `IPK kumulatif saat ini <b>${lastPt.ipk.toFixed(2)}</b> pada <b>S${lastPt.sem}</b> (titik terendah <b>S${lowestPt.sem}: ${lowestPt.ipk.toFixed(2)}</b>).`;

  return `
    <div class="space-y-2">
      <div class="flex items-center justify-between gap-2">
        <span class="text-xs font-extrabold text-slate-900">Pertumbuhan IPK Kumulatif</span>
        <span class="px-2 py-0.5 rounded-md bg-sageSoft text-[10px] font-extrabold text-emeraldDark tabular-nums whitespace-nowrap">
          IPK S${lastPt.sem}: ${appState.hideGpa ? "•••" : lastPt.ipk.toFixed(2)}
        </span>
      </div>

      <div class="flex flex-wrap items-center gap-1.5">
        <span class="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-sageSoft text-emeraldDark tabular-nums">
          Bangkit ${appState.hideGpa ? "•••" : `${recoverySign}${recoveryDiff.toFixed(2)}`} dari S${lowestPt.sem} (${appState.hideGpa ? "•••" : lowestPt.ipk.toFixed(2)})
        </span>
        <span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-600 tabular-nums">
          S${firstPt.sem}→S${lastPt.sem}: ${appState.hideGpa ? "•••" : `${overallSign}${overallDiff.toFixed(2)}`}
        </span>
      </div>

      <div class="rounded-2xl bg-sageCanvas/60 border border-emerald-950/10 px-2 py-1.5">
        <svg viewBox="0 0 ${width} ${height}" class="w-full h-36 block overflow-visible">
          <defs>
            <linearGradient id="ipkGrowthAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#134E2E" stop-opacity="0.22" />
              <stop offset="100%" stop-color="#134E2E" stop-opacity="0.01" />
            </linearGradient>
          </defs>
          ${yTicks}
          <line x1="${padLeft}" y1="${targetY.toFixed(1)}" x2="${width - padRight}" y2="${targetY.toFixed(1)}" stroke="#134E2E" stroke-width="1.2" stroke-dasharray="4 3" opacity="0.55" />
          ${areaPath ? `<path d="${areaPath}" fill="url(#ipkGrowthAreaGrad)" />` : ""}
          ${linePath ? `<path d="${linePath}" fill="none" stroke="#134E2E" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" />` : ""}
          ${dotsAndLabels}
        </svg>
      </div>

      <p class="text-[11px] text-slate-600 leading-snug">
        ${comebackNoteHtml}
      </p>
    </div>
  `;
}

function renderHomeView() {
  const ov = getAcademicOverview();
  const cum = getCumulativeSummary();
  const semSummary = getSemesterSummary(appState.activeSemester);
  const targetSks = Math.max(1, Number(appState.student.target_sks || 144));
  const pct = ov.hasData
    ? Math.min(100, Math.round((ov.sksLulus / targetSks) * 100))
    : 0;
  const setText = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  setText(
    "homeIpkLulus",
    ov.hasData ? (appState.hideGpa ? "•••" : ov.ipkLulus.toFixed(2)) : "-",
  );
  setText(
    "homeIpkTotalSmall",
    ov.hasData
      ? `IPK Total (pembanding): ${appState.hideGpa ? "•••" : ov.ipkTotal.toFixed(2)}`
      : "IPK Total (pembanding): -",
  );
  setText(
    "homeSksLulus",
    ov.hasData ? `${ov.sksLulus} / ${ov.targetSks} SKS` : "-",
  );
  setText("homeSksProgressPct", ov.hasData ? `${pct}%` : "0%");
  setText("homeSksTempuh", ov.hasData ? `${ov.sksTempuh} SKS` : "-");
  setText("homeSisaSks", ov.hasData ? `${ov.sisaSks} SKS lagi` : "-");
  setText("homeSksGagal", ov.hasData ? `${ov.sksGagal} SKS` : "-");
  const kpiCpa = document.getElementById("kpiCpa");
  const kpiTotalSks = document.getElementById("kpiTotalSks");
  const kpiTargetSksLabel = document.getElementById("kpiTargetSksLabel");
  const kpiSksPercent = document.getElementById("kpiSksPercent");
  const kpiSksBar = document.getElementById("kpiSksBar");
  const kpiActiveSemLabel = document.getElementById("kpiActiveSemLabel");
  const kpiActiveSemSks = document.getElementById("kpiActiveSemSks");
  const kpiActiveSemGpa = document.getElementById("kpiActiveSemGpa");
  const hideGpaIcon = document.getElementById("hideGpaIcon");
  const homeQuoteText = document.getElementById("homeQuoteText");
  if (kpiCpa)
    kpiCpa.textContent = ov.hasData
      ? appState.hideGpa
        ? "•••"
        : ov.ipkLulus.toFixed(2)
      : formatGpaValue(cum.gpa, cum.hasData);
  if (kpiTotalSks)
    kpiTotalSks.textContent = ov.hasData
      ? String(ov.sksLulus)
      : cum.hasData
        ? String(cum.sks)
        : "-";
  if (kpiTargetSksLabel) kpiTargetSksLabel.textContent = `/ ${targetSks} SKS`;
  if (kpiSksPercent) kpiSksPercent.textContent = ov.hasData ? `${pct}%` : "-";
  if (kpiSksBar) kpiSksBar.style.width = `${pct}%`;
  if (kpiActiveSemLabel)
    kpiActiveSemLabel.textContent = `IPS Sem. ${appState.activeSemester}`;
  if (kpiActiveSemSks)
    kpiActiveSemSks.textContent = semSummary.hasData
      ? `${semSummary.sks} SKS`
      : "- SKS";
  if (kpiActiveSemGpa)
    kpiActiveSemGpa.textContent = formatGpaValue(
      semSummary.gpa,
      semSummary.hasData,
    );
  if (hideGpaIcon)
    hideGpaIcon.setAttribute(
      "data-lucide",
      appState.hideGpa ? "eye-off" : "eye",
    );
  if (homeQuoteText && Array.isArray(MOTIVATIONAL_QUOTES)) {
    const idx = appState.activeSemester % MOTIVATIONAL_QUOTES.length;
    homeQuoteText.textContent = MOTIVATIONAL_QUOTES[idx];
  }

  const sems = getAvailableSemesters();

  const trendChart = document.getElementById("semesterTrendChart");
  if (trendChart) {
    trendChart.innerHTML = renderSemesterTrendBarCard(sems, ov);
  }

  const distList = document.getElementById("gradeDistributionList");
  if (distList) {
    const isEffectiveMode = getGradeDonutMode() !== "raw";
    const mode = isEffectiveMode ? "effective" : "raw";
    const counts = {};
    GRADE_ORDER.forEach((g) => (counts[g] = 0));
    let totalCourses = 0;
    let fixedECount = 0;
    const allCourses = appState.courses || [];

    allCourses.forEach((c) => {
      const g = String(c.grade || "").toUpperCase();
      const replacement = resolveReplacementForCourse(c, allCourses);

      if (isEffectiveMode && replacement) {
        if (g === "E") fixedECount += 1;
        return;
      }

      if (g in counts) {
        counts[g] += 1;
        totalCourses += 1;
      }
    });

    distList.innerHTML = `
      <div class="space-y-3.5">
        ${renderGradeDonutChart(counts, totalCourses, {
          mode,
          fixedECount,
          activeECount: Number(counts["E"] || 0),
        })}
        <div class="pt-3 border-t border-slate-100">
          ${renderIpkGrowthChart(sems, ov)}
        </div>
      </div>
    `;
  }
  recalculateHomeSem7Simulation();
  renderSimSem7();
  refreshLucideIcons();
}

function toggleMarkRetake(courseId) {
  const idNum = Number(courseId);
  if (appState.retakeDrafts[idNum] === "A") delete appState.retakeDrafts[idNum];
  else appState.retakeDrafts[idNum] = "A";
  renderAttentionView();
}

function renderRetakePromptsHtml(pendingPrompts = []) {
  if (!Array.isArray(pendingPrompts) || pendingPrompts.length === 0) return "";
  return `<div class="space-y-2.5">${pendingPrompts
    .map((p) => {
      const oldSem = Number(p.oldCourse.semester || 1);
      const newSem = Number(p.newCourse.semester || 1);
      return `<div class="bg-amber-50/90 border border-amber-200 rounded-3xl p-4 space-y-3"><div class="space-y-1"><p class="text-[11px] font-extrabold uppercase tracking-wide text-amber-900">Konfirmasi Mata Kuliah Ulangan (Perlu Perhatian)</p><p class="text-xs sm:text-sm font-bold text-slate-900 leading-relaxed">Apakah mata kuliah <strong>${escapeHtml(p.oldCourse.name)}</strong> (Nilai ${escapeHtml(p.oldCourse.grade)} · Sem. ${oldSem}) dan <strong>${escapeHtml(p.newCourse.name)}</strong> (Nilai ${escapeHtml(p.newCourse.grade)} · Sem. ${newSem}) adalah mata kuliah yang diulang?</p></div><div class="flex items-center gap-2"><button type="button" onclick="answerRetakeConfirmation('${p.key}', true)" class="flutter-tap px-3.5 py-1.5 rounded-xl bg-emeraldDark hover:bg-emerald-950 text-white text-xs font-extrabold cursor-pointer">Ya</button><button type="button" onclick="answerRetakeConfirmation('${p.key}', false)" class="flutter-tap px-3.5 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-extrabold cursor-pointer">Tidak</button></div></div>`;
    })
    .join("")}</div>`;
}

function renderAttentionView() {
  const ov = getAcademicOverview();
  const badge = document.getElementById("attentionCountBadge");
  const totalSksBadge = document.getElementById("attentionTotalSksBadge");
  const container = document.getElementById("attentionListContainer");

  const activeCount = ov.activeAttentionCourses?.length || 0;
  const activeSks = (ov.activeAttentionCourses || []).reduce(
    (sum, item) => sum + Math.max(0, Number(item.sks || 0)),
    0,
  );

  if (badge) badge.textContent = `${activeCount} MK`;
  if (totalSksBadge) totalSksBadge.textContent = `${activeSks} SKS`;
  if (!container) return;

  if (!ov.hasData) {
    container.innerHTML = `
      <div class="bg-white rounded-3xl border border-emerald-950/10 p-6 text-center space-y-1.5">
        <p class="text-sm font-extrabold text-slate-900">Belum ada data, coba simulasi dari sini</p>
        <p class="text-xs text-slate-500">Input KHS atau upload PDF dulu untuk melihat mata kuliah bernilai C atau E.</p>
      </div>
    `;
    updateAttentionSimulationPreview();
    refreshLucideIcons();
    return;
  }

  const promptsHtml = renderRetakePromptsHtml(ov.pendingPrompts);

  const activeListHtml =
    activeCount === 0
      ? `
        <div class="bg-white rounded-2xl border border-emerald-950/10 p-4 text-center space-y-1">
          <p class="text-xs sm:text-sm font-extrabold text-slate-900">Tidak ada MK aktif yang perlu perhatian</p>
          <p class="text-xs text-slate-500">Semua MK bermasalah sudah teratasi atau tidak ada nilai E/C/C+ aktif.</p>
        </div>
      `
      : `
        <div class="space-y-2">
          ${ov.activeAttentionCourses
            .map((c, idx) => {
              const isMarked = appState.retakeDrafts[c.id] === "A";
              const gradeUp = String(c.grade || "").toUpperCase();
              const gradeBadgeStyle =
                gradeUp === "E"
                  ? "bg-rose-100 text-rose-800"
                  : "bg-amber-100 text-amber-950";
              const candidates = findRetakeCandidates(
                c,
                appState.courses || [],
              );
              const topCand = candidates[0] || null;

              return `
                <div class="bg-white rounded-2xl border ${
                  isMarked
                    ? "border-emeraldDark ring-1 ring-emeraldDark/20 bg-sageCanvas/40"
                    : "border-emerald-950/10 hover:border-emerald-950/20"
                } px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors">
                  <div class="min-w-0 space-y-1">
                    <div class="flex flex-wrap items-center gap-1.5">
                      <span class="text-[11px] font-extrabold text-slate-400 tabular-nums">#${idx + 1}</span>
                      <span class="px-2 py-0.5 rounded-lg text-[10px] font-extrabold ${gradeBadgeStyle}">
                        Nilai ${escapeHtml(c.grade)}
                      </span>
                      <span class="text-[11px] font-bold text-slate-500 tabular-nums">
                        Semester ${Number(c.semester || 1)} · ${Number(c.sks || 0)} SKS
                      </span>
                    </div>
                    <p class="text-xs sm:text-sm font-extrabold text-slate-900 leading-snug break-words">
                      ${escapeHtml(c.name)}
                    </p>
                  </div>

                  <div class="flex flex-wrap items-center gap-1.5 shrink-0">
                    ${
                      topCand
                        ? `
                          <button
                            type="button"
                            onclick="linkRetakeCourse(${c.id}, ${topCand.id})"
                            class="flutter-tap px-2.5 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 text-[11px] font-extrabold cursor-pointer"
                          >
                            Ulang → ${escapeHtml(topCand.name)} (Sem ${Number(topCand.semester || 1)})
                          </button>
                        `
                        : ""
                    }
                    <button
                      type="button"
                      onclick="toggleMarkRetake(${c.id})"
                      class="flutter-tap px-3 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer ${
                        isMarked
                          ? "bg-emeraldDark text-white"
                          : "bg-sageCanvas hover:bg-sageSoft text-emeraldDark border border-emerald-900/15"
                      }"
                    >
                      <i data-lucide="${isMarked ? "check" : "bookmark-plus"}" class="w-3.5 h-3.5"></i>
                      <span>${isMarked ? "Ditandai mau diulang" : "Tandai mau diulang"}</span>
                    </button>
                  </div>
                </div>
              `;
            })
            .join("")}
        </div>
      `;

  const fixedListHtml =
    ov.fixedCourses.length === 0
      ? ""
      : `
        <div class="bg-white rounded-3xl border border-emerald-950/10 p-4 sm:p-5 space-y-3">
          <div class="flex items-center justify-between gap-2">
            <h3 class="text-xs sm:text-sm font-extrabold text-emeraldDark">
              Yang Udah Berhasil Diperbaiki ✅
            </h3>
            <span class="px-2.5 py-0.5 rounded-full bg-sageSoft text-emeraldDark text-[11px] font-extrabold tabular-nums">
              ${ov.fixedCourses.length} MK
            </span>
          </div>

          <div class="space-y-2">
            ${ov.fixedCourses
              .map(
                (c) => `
                  <div class="bg-sageCanvas/80 rounded-2xl border border-emerald-900/10 px-3.5 py-2.5 flex items-center justify-between gap-3">
                    <div class="min-w-0">
                      <p class="text-xs sm:text-sm font-extrabold text-slate-900 truncate">${escapeHtml(c.name)}</p>
                      <p class="text-[11px] text-slate-600 tabular-nums">
                        ${escapeHtml(c.grade)} → <strong class="text-emeraldDark">${escapeHtml(c.replacementGrade)}</strong> ✅ (Sem ${c.replacementSemester})
                      </p>
                    </div>
                    <span class="px-2.5 py-1 rounded-xl bg-white border border-emerald-950/10 text-emeraldDark text-[11px] font-extrabold tabular-nums shrink-0">
                      +${Number(c.gradeDiff || 0).toFixed(2)}
                    </span>
                  </div>
                `,
              )
              .join("")}
          </div>

          <p class="text-xs font-bold text-slate-700 bg-sageSoft/60 rounded-2xl px-3.5 py-2.5">
            Kamu udah berhasil naikin ${ov.fixedCourses.length} matkul. IPK Lulus kamu saat ini di
            <span class="text-emeraldDark font-extrabold tabular-nums">${appState.hideGpa ? "•••" : ov.ipkLulus.toFixed(2)}</span>
            gara-gara ini.
          </p>
        </div>
      `;

  container.innerHTML = `
    <div class="space-y-4">
      ${promptsHtml}
      <div class="space-y-2.5">
        <div class="flex items-center justify-between gap-2 px-1">
          <h3 class="text-xs sm:text-sm font-extrabold text-slate-900">
            Yang Masih Perlu Perhatian (Yang Belum Beres)
          </h3>
          <span class="text-[11px] font-bold text-slate-500 tabular-nums">${activeCount} MK</span>
        </div>
        ${activeListHtml}
      </div>
      ${fixedListHtml}
    </div>
  `;

  updateAttentionSimulationPreview();
  refreshLucideIcons();
}

function setRetakeDraft(courseId, grade) {
  appState.retakeDrafts[Number(courseId)] = normalizeClientGrade(grade);
  updateAttentionSimulationPreview();
}
function normalizeClientGrade(g) {
  const up = String(g || "").toUpperCase();
  return GRADE_ORDER.includes(up) ? up : "B";
}
function updateAttentionSimulationPreview() {
  const simEl = document.getElementById("retakeSimCpa");
  if (!simEl) return;
  if (!hasCourseData()) {
    simEl.textContent = "-";
    return;
  }
  const ov = getAcademicOverview();
  const markedIds = new Set(
    Object.entries(appState.retakeDrafts)
      .filter(([, grade]) => grade === "A")
      .map(([id]) => Number(id)),
  );
  const targetIds =
    markedIds.size > 0
      ? markedIds
      : new Set(ov.activeAttentionCourses.map((c) => Number(c.id)));
  const simulated = (appState.courses || []).map((c) =>
    targetIds.has(Number(c.id)) ? { ...c, grade: "A" } : c,
  );
  const simRes = calculateGpaFromCourses(simulated);
  simEl.textContent = formatGpaValue(simRes.gpa, simRes.hasData);
}
function applyRetakeSimulation() {
  if (!hasCourseData()) {
    showToast("Belum ada data mata kuliah untuk disimulasikan.", "info");
    return;
  }
  updateAttentionSimulationPreview();
  const simEl = document.getElementById("retakeSimCpa");
  const projText = simEl ? simEl.textContent : "-";
  const markedCount = Object.values(appState.retakeDrafts).filter(
    (g) => g === "A",
  ).length;
  const label =
    markedCount > 0
      ? `Simulasi ${markedCount} matkul ditandai → Proyeksi IPK: ${projText} (nilai asli tidak berubah).`
      : `Simulasi semua matkul C/E → Proyeksi IPK: ${projText} (nilai asli tidak berubah).`;
  showToast(label, "success");
}
function buildCommandInstruction(targetCpa, nextSks, cum) {
  if (!cum.hasData && cum.sks <= 0)
    return "Belum ada data, coba simulasi dari sini";
  const totalAfter = cum.sks + nextSks;
  const neededTotalPoints = targetCpa * totalAfter;
  const neededNextPoints = neededTotalPoints - cum.points;
  if (neededNextPoints <= nextSks * 3.0)
    return `Kamu wajib dapat minimal B di ${nextSks} SKS semester depan. Kamu gak boleh dapat C.`;
  let sksA = Math.ceil((neededNextPoints - 3.0 * nextSks) / 1.0);
  sksA = Math.max(1, Math.min(nextSks, sksA));
  const sksB = Math.max(0, nextSks - sksA);
  if (neededNextPoints > nextSks * 4.0)
    return `Target IPK ${targetCpa.toFixed(2)} butuh nilai di atas A di ${nextSks} SKS. Wajib dapat A di semua ${nextSks} SKS dan ulang MK bernilai rendah.`;
  if (sksB === 0)
    return `Kamu wajib dapat A di ${sksA} SKS. Kamu gak boleh dapat C.`;
  return `Kamu wajib dapat A di ${sksA} SKS, sisanya minimal B (${sksB} SKS). Kamu gak boleh dapat C.`;
}
function applySuggestedTargetGpa(newTarget) {
  const input = document.getElementById("targetCpaInput");
  if (!input) return;
  const clamped = Math.max(
    Number(input.min || 2.0),
    Math.min(Number(input.max || 4.0), Number(newTarget || 3.0)),
  );
  input.value = clamped.toFixed(2);
  recalculateTargetSimulator();
}
function recalculateTargetSimulator(options = {}) {
  const targetInput = document.getElementById("targetCpaInput");
  const nextSksInput = document.getElementById("nextSemSksInput");
  const projIpsInput = document.getElementById("projectedIpsInput");
  const targetCpa = Math.max(0, Math.min(4, Number(targetInput?.value || 3.5)));
  const nextSks = Math.max(1, Math.min(24, Number(nextSksInput?.value || 20)));
  const projIps = Math.max(0, Math.min(4, Number(projIpsInput?.value || 3.6)));
  const targetCpaDisplay = document.getElementById("targetCpaDisplay");
  const nextSemSksDisplay = document.getElementById("nextSemSksDisplay");
  const projectedIpsDisplay = document.getElementById("projectedIpsDisplay");
  const simLinkedBadge = document.getElementById("simLinkedBadge");
  const simProj = getSimSem7Projection();

  if (targetCpaDisplay) targetCpaDisplay.textContent = targetCpa.toFixed(2);
  if (nextSemSksDisplay) nextSemSksDisplay.textContent = `${nextSks} SKS`;
  if (projectedIpsDisplay) projectedIpsDisplay.textContent = projIps.toFixed(2);
  if (simLinkedBadge) {
    simLinkedBadge.classList.toggle("hidden", !simProj.hasSimCourses);
  }

  const ov = getAcademicOverview();
  const baseCum = ov.hasData
    ? {
        hasData: true,
        sks: ov.sksLulus,
        points: ov.totalPoints,
        gpa: ov.ipkLulus,
      }
    : getCumulativeSummary();
  const cum = baseCum.hasData
    ? baseCum
    : {
        hasData: false,
        sks: 0,
        points: 0,
        gpa: 0,
      };

  const reqIpsEl = document.getElementById("requiredIpsValue");
  const projCpaEl = document.getElementById("projectedCpaValue");
  const projHintEl = document.getElementById("projectedCpaHint");
  const statusBadge = document.getElementById("targetStatusBadge");
  const recText = document.getElementById("targetRecommendationText");
  const guideContainer = document.getElementById(
    "impossibleTargetGuideContainer",
  );

  if (!cum.hasData && !simProj.hasSimCourses) {
    if (reqIpsEl) reqIpsEl.textContent = "-";
    if (projCpaEl) projCpaEl.textContent = "-";
    if (projHintEl) projHintEl.textContent = "";
    if (statusBadge) {
      statusBadge.className =
        "px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 text-[11px] font-extrabold";
      statusBadge.textContent = "Data Kosong";
    }
    if (recText)
      recText.textContent = "Belum ada data, coba simulasi dari sini";
    if (guideContainer) guideContainer.innerHTML = "";
    if (!options.skipSimRender) renderSimSem7();
    return;
  }

  const newTotalSks = cum.sks + nextSks;
  const targetSks = Math.max(
    1,
    Number(ov.targetSks || appState.student?.target_sks || 144),
  );
  const reqIps = (targetCpa * newTotalSks - cum.points) / nextSks;
  const projCpa = (cum.points + projIps * nextSks) / newTotalSks;
  const maxPossibleCpaWithPerfectIps =
    (cum.points + 4.0 * nextSks) / newTotalSks;
  const lowCourses = ov.hasData
    ? ov.activeAttentionCourses
    : getAttentionCourses();

  if (projCpaEl)
    projCpaEl.textContent = appState.hideGpa ? "•••" : projCpa.toFixed(2);
  if (projHintEl) {
    if (!cum.hasData) {
      projHintEl.textContent = `Dihitung dari ${simProj.simCount} MK simulasi (${nextSks} SKS, rata-rata prediksi ${projIps.toFixed(2)}) karena transkrip asli masih 0 SKS.`;
    } else {
      const currentGpaFormatted = formatGpaValue(cum.gpa, cum.hasData);
      const simSuffix = simProj.hasSimCourses
        ? ` (mengikuti ${simProj.simCount} MK simulasi: ${nextSks} SKS, rata-rata prediksi ${projIps.toFixed(2)})`
        : "";
      projHintEl.textContent = `Kenapa cuma ${appState.hideGpa ? "•••" : projCpa.toFixed(2)}? Karena IPK lama kamu ${currentGpaFormatted} dengan ${cum.sks} SKS masih narik ke bawah${simSuffix}.`;
    }
  }

  const isImpossible = reqIps > 4.0;
  if (reqIpsEl) {
    if (appState.hideGpa) reqIpsEl.textContent = "•••";
    else if (isImpossible)
      reqIpsEl.innerHTML = `<span class="text-rose-700">MUSTAHIL ❌</span>`;
    else reqIpsEl.textContent = Math.max(0, reqIps).toFixed(2);
  }
  if (statusBadge) {
    if (isImpossible) {
      statusBadge.className =
        "px-2.5 py-1 rounded-full bg-rose-100 text-rose-800 text-[11px] font-extrabold";
      statusBadge.textContent = "Target Terlalu Tinggi";
    } else if (reqIps <= 0) {
      statusBadge.className =
        "px-2.5 py-1 rounded-full bg-sageSoft text-emeraldDark text-[11px] font-extrabold";
      statusBadge.textContent = "Sudah Tercapai";
    } else {
      statusBadge.className =
        "px-2.5 py-1 rounded-full bg-sageSoft text-emeraldDark text-[11px] font-extrabold";
      statusBadge.textContent = "Rencana Aksi";
    }
  }
  if (recText) {
    if (isImpossible)
      recText.textContent = `Target ${targetCpa.toFixed(2)} gak bisa dicapai cuma dengan ${nextSks} SKS semester depan. Kamu butuh IPS ${reqIps.toFixed(2)}, padahal maksimal 4.00.`;
    else recText.textContent = buildCommandInstruction(targetCpa, nextSks, cum);
  }
  if (guideContainer) {
    if (!isImpossible) {
      guideContainer.innerHTML = "";
    } else {
      const flooredMaxTarget =
        Math.floor(maxPossibleCpaWithPerfectIps * 100) / 100;
      const suggestedTarget = Math.max(2.0, Math.min(4.0, flooredMaxTarget));
      const lowCount = lowCourses.length;
      guideContainer.innerHTML = `<div class="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1"><div class="p-3.5 rounded-2xl bg-amber-50/80 border border-amber-200 flex flex-col justify-between gap-3"><div class="space-y-1"><p class="text-[11px] font-extrabold text-amber-900">Opsi 1: Turunin Targetnya</p><p class="text-xs text-slate-700 leading-relaxed">Kalau kamu dapat IPS 4.00 sempurna di ${nextSks} SKS, IPK maksimal kamu cuma jadi <strong class="tabular-nums">${suggestedTarget.toFixed(2)}</strong>. Mau ganti target ke ${suggestedTarget.toFixed(2)}?</p></div><button type="button" onclick="applySuggestedTargetGpa(${suggestedTarget})" class="flutter-tap w-fit px-3 py-1.5 rounded-xl bg-amber-900 hover:bg-amber-950 text-white text-xs font-extrabold cursor-pointer">Ganti Target ke ${suggestedTarget.toFixed(2)}</button></div><div class="p-3.5 rounded-2xl bg-sageCanvas border border-emerald-900/15 flex flex-col justify-between gap-3"><div class="space-y-1"><p class="text-[11px] font-extrabold text-emeraldDark">Opsi 2: Ulang MK Jelek + Ambil SKS</p><p class="text-xs text-slate-700 leading-relaxed">Biar bisa ke ${targetCpa.toFixed(2)}, kamu harus ulang ${lowCount} MK yang E/C itu dulu. Klik di sini buat liat efeknya.</p></div><button type="button" onclick="switchPage('attention')" class="flutter-tap w-fit px-3 py-1.5 rounded-xl bg-emeraldDark hover:bg-emerald-950 text-white text-xs font-extrabold cursor-pointer">Lihat Efek Ulang MK</button></div></div>`;
      refreshLucideIcons();
    }
  }

  const topProjIpkEl = document.getElementById("topProjIpkValue");
  const topProjSimPtsEl = document.getElementById("topProjSimPointsMeta");
  const topProjSksEl = document.getElementById("topProjSksValue");
  const topProjBaseSksEl = document.getElementById("topProjBaseSksMeta");
  const topProjRemEl = document.getElementById("topProjRemValue");
  const topProjTargetSksEl = document.getElementById("topProjTargetSksMeta");
  const targetBaseInfoEl = document.getElementById("targetBaseInfoLabel");

  const activeProjIpk = simProj.hasSimCourses ? simProj.projectedIpk : projCpa;
  const activeSimPoints = simProj.hasSimCourses
    ? simProj.simPoints
    : projIps * nextSks;
  const activeSimSks = simProj.hasSimCourses ? simProj.simSks : nextSks;
  const activeProjSksLulus = simProj.hasSimCourses
    ? simProj.projectedSksLulus
    : newTotalSks;
  const activeProjRem = Math.max(0, targetSks - activeProjSksLulus);

  if (targetBaseInfoEl) {
    targetBaseInfoEl.textContent = `Asli: ${appState.hideGpa ? "•••" : cum.gpa.toFixed(2)} (${cum.sks} SKS)`;
  }
  if (topProjIpkEl) {
    topProjIpkEl.textContent = appState.hideGpa
      ? "•••"
      : activeProjIpk.toFixed(2);
  }
  if (topProjSimPtsEl) {
    topProjSimPtsEl.textContent = `Poin Simulasi: ${activeSimPoints.toFixed(1)} (${activeSimSks} SKS)`;
  }
  if (topProjSksEl) {
    topProjSksEl.textContent = `${activeProjSksLulus} / ${targetSks} SKS`;
  }
  if (topProjBaseSksEl) {
    topProjBaseSksEl.textContent = `Transkrip asli: ${cum.sks} SKS`;
  }
  if (topProjRemEl) {
    topProjRemEl.textContent = `${activeProjRem} SKS lagi`;
  }
  if (topProjTargetSksEl) {
    topProjTargetSksEl.textContent = `Target lulus: ${targetSks} SKS`;
  }

  if (!options.skipSimRender) renderSimSem7();
}
function renderTranscriptView() {
  const semFilter = document.getElementById("transcriptSemesterFilter");
  const refSelect = document.getElementById("reflectionSemesterSelect");
  const refNote = document.getElementById("reflectionNoteInput");
  const searchVal = (
    document.getElementById("transcriptSearchInput")?.value || ""
  )
    .trim()
    .toLowerCase();
  const sems = getAvailableSemesters();
  const currentFilterVal = semFilter?.value || "all";
  if (semFilter)
    semFilter.innerHTML =
      `<option value="all">Semua Semester</option>` +
      sems
        .map(
          (s) =>
            `<option value="${s}" ${String(currentFilterVal) === String(s) ? "selected" : ""}>Semester ${s}</option>`,
        )
        .join("");
  if (refSelect) {
    const activeRefSem = Number(
      refSelect.value || appState.activeSemester || 1,
    );
    refSelect.innerHTML = sems
      .map(
        (s) =>
          `<option value="${s}" ${s === activeRefSem ? "selected" : ""}>Semester ${s}</option>`,
      )
      .join("");
    if (refNote)
      refNote.value = appState.reflections[String(refSelect.value)] || "";
  }
  const container = document.getElementById("transcriptCoursesContainer");
  if (!container) return;
  const filtered = (appState.courses || []).filter((c) => {
    const matchSem =
      currentFilterVal === "all" ||
      Number(c.semester) === Number(currentFilterVal);
    const matchQuery =
      !searchVal ||
      String(c.name || "")
        .toLowerCase()
        .includes(searchVal) ||
      String(c.code || "")
        .toLowerCase()
        .includes(searchVal);
    return matchSem && matchQuery;
  });
  if (filtered.length === 0) {
    container.innerHTML = `<div class="bg-white rounded-3xl border border-emerald-950/10 p-6 text-center space-y-2"><div class="w-10 h-10 rounded-2xl bg-sageSoft text-emeraldDark flex items-center justify-center mx-auto"><i data-lucide="book-open" class="w-5 h-5"></i></div><p class="text-sm font-extrabold text-slate-900">Belum ada mata kuliah</p><p class="text-xs text-slate-500">Klik "Input KHS" atau "Upload PDF" untuk menambahkan data.</p></div>`;
    refreshLucideIcons();
    return;
  }
  const grouped = new Map();
  filtered.forEach((c) => {
    const s = Number(c.semester || 1);
    if (!grouped.has(s)) grouped.set(s, []);
    grouped.get(s).push(c);
  });
  container.innerHTML = Array.from(grouped.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([sem, list]) => {
      const sum = calculateGpaFromCourses(list);
      const rows = list
        .map(
          (c) =>
            `<div class="py-2.5 flex items-center justify-between gap-3 border-t border-slate-100 first:border-t-0"><div class="min-w-0"><div class="flex items-center gap-2">${c.code ? `<span class="text-[10px] font-extrabold text-emerald-800 bg-sageSoft px-2 py-0.5 rounded-md">${escapeHtml(c.code)}</span>` : ""}<span class="text-[11px] font-bold text-slate-500">${c.sks} SKS</span></div><p class="text-xs sm:text-sm font-bold text-slate-900 truncate mt-0.5">${escapeHtml(c.name)}</p></div><div class="flex items-center gap-2 shrink-0"><span class="px-2.5 py-1 rounded-xl bg-sageCanvas text-slate-900 text-xs font-extrabold tabular-nums">${escapeHtml(c.grade)}</span><button type="button" onclick="openEditCourseModal(${c.id})" title="Edit" class="flutter-tap p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"><i data-lucide="pencil" class="w-3.5 h-3.5"></i></button><button type="button" onclick="deleteCourseItem(${c.id})" title="Hapus" class="flutter-tap p-1.5 rounded-lg hover:bg-rose-50 text-slate-500 hover:text-rose-600 cursor-pointer"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button></div></div>`,
        )
        .join("");
      return `<div class="bg-white rounded-3xl border border-emerald-950/10 p-4 sm:p-5 space-y-2"><div class="flex items-center justify-between gap-2"><h3 class="text-xs sm:text-sm font-extrabold text-slate-900">Semester ${sem}</h3><span class="text-xs font-extrabold text-emeraldDark tabular-nums">IPS ${formatGpaValue(sum.gpa, sum.hasData)} · ${sum.sks} SKS</span></div><div>${rows}</div></div>`;
    })
    .join("");
  refreshLucideIcons();
}
function handleTranscriptFilterChange() {
  renderTranscriptView();
}
function handleReflectionSemesterChange() {
  const sel = document.getElementById("reflectionSemesterSelect");
  const note = document.getElementById("reflectionNoteInput");
  if (sel && note) note.value = appState.reflections[String(sel.value)] || "";
}
async function saveReflectionNote() {
  const sel = document.getElementById("reflectionSemesterSelect");
  const note = document.getElementById("reflectionNoteInput");
  const semester = Number(sel?.value || appState.activeSemester || 1);
  const text = String(note?.value || "").trim();
  try {
    const data = await callApi("save_reflection", { semester, note: text });
    applyWorkspacePayload(data);
    showToast(`Refleksi Semester ${semester} tersimpan.`, "success");
  } catch (err) {
    showToast(err.message, "error");
  }
}
async function renderCurrentView() {
  await loadViewTemplate(appState.activePage);
  if (appState.activePage === "home") renderHomeView();
  else if (appState.activePage === "attention") renderAttentionView();
  else if (appState.activePage === "target") {
    renderSimSem7();
    syncTargetSimulatorFromSimCourses();
    recalculateTargetSimulator();
  } else if (appState.activePage === "transcript") renderTranscriptView();
}
async function switchPage(pageName) {
  if (!VIEW_TEMPLATES[pageName]) return;
  appState.activePage = pageName;
  localStorage.setItem(STORAGE_KEYS.ACTIVE_PAGE, pageName);
  updateChromeUi();
  await renderCurrentView();
}
async function selectActiveSemester(sem) {
  appState.activeSemester = Number(sem || 1);
  updateChromeUi();
  if (appState.activePage === "home") renderHomeView();
}
function toggleHideGpa() {
  appState.hideGpa = !appState.hideGpa;
  localStorage.setItem(STORAGE_KEYS.HIDE_GPA, appState.hideGpa ? "1" : "0");
  updateChromeUi();
  if (appState.activePage === "home") renderHomeView();
  else if (appState.activePage === "attention")
    updateAttentionSimulationPreview();
  else if (appState.activePage === "target") recalculateTargetSimulator();
  else if (appState.activePage === "transcript") renderTranscriptView();
}
function populateCourseModalSelects(selectedSem = null, selectedGrade = "B") {
  const semSel = document.getElementById("courseSemester");
  const gradeSel = document.getElementById("courseGrade");
  const maxSem = Math.max(8, ...getAvailableSemesters());
  if (semSel) {
    const targetSem = selectedSem ?? appState.activeSemester ?? 1;
    semSel.innerHTML = Array.from({ length: maxSem }, (_, idx) => idx + 1)
      .map(
        (s) =>
          `<option value="${s}" ${Number(s) === Number(targetSem) ? "selected" : ""}>Semester ${s}</option>`,
      )
      .join("");
  }
  if (gradeSel)
    gradeSel.innerHTML = GRADE_ORDER.map(
      (g) =>
        `<option value="${g}" ${g === selectedGrade ? "selected" : ""}>${g} (${GRADE_POINTS[g].toFixed(1)})</option>`,
    ).join("");
}
function switchKhsTab(tab) {
  const isManual = tab !== "import";
  const form = document.getElementById("manualCourseForm");
  const panel = document.getElementById("pdfImportPanel");
  const tabManual = document.getElementById("khsTabManual");
  const tabImport = document.getElementById("khsTabImport");
  if (form) form.classList.toggle("hidden", !isManual);
  if (panel) panel.classList.toggle("hidden", isManual);
  if (tabManual)
    tabManual.className = isManual
      ? "py-2 rounded-xl text-xs font-extrabold bg-white text-emeraldDark shadow-sm flex items-center justify-center gap-1.5 cursor-pointer"
      : "py-2 rounded-xl text-xs font-extrabold text-slate-600 flex items-center justify-center gap-1.5 cursor-pointer";
  if (tabImport)
    tabImport.className = !isManual
      ? "py-2 rounded-xl text-xs font-extrabold bg-white text-emeraldDark shadow-sm flex items-center justify-center gap-1.5 cursor-pointer"
      : "py-2 rounded-xl text-xs font-extrabold text-slate-600 flex items-center justify-center gap-1.5 cursor-pointer";
  refreshLucideIcons();
}
function openKhsModal(tab = "manual") {
  const modal = document.getElementById("khsModal");
  if (!modal) {
    showToast("Modal KHS belum termuat.", "error");
    return;
  }
  document.getElementById("courseEditId").value = "";
  document.getElementById("courseCode").value = "";
  document.getElementById("courseName").value = "";
  document.getElementById("courseSks").value = "3";
  document.getElementById("saveCourseBtnLabel").textContent =
    "Simpan Mata Kuliah";
  populateCourseModalSelects(appState.activeSemester, "B");
  switchKhsTab(tab);
  modal.classList.remove("hidden");
  refreshLucideIcons();
}
function openEditCourseModal(courseId) {
  const course = (appState.courses || []).find(
    (c) => Number(c.id) === Number(courseId),
  );
  if (!course) return;
  openKhsModal("manual");
  document.getElementById("courseEditId").value = String(course.id);
  document.getElementById("courseCode").value = course.code || "";
  document.getElementById("courseName").value = course.name || "";
  document.getElementById("courseSks").value = String(course.sks || 3);
  document.getElementById("saveCourseBtnLabel").textContent =
    "Perbarui Mata Kuliah";
  populateCourseModalSelects(course.semester, course.grade);
}
function closeKhsModal() {
  document.getElementById("khsModal")?.classList.add("hidden");
}
async function handleManualCourseSubmit(event) {
  event.preventDefault();
  const payload = {
    id: document.getElementById("courseEditId")?.value || "",
    semester: Number(document.getElementById("courseSemester")?.value || 1),
    code: (document.getElementById("courseCode")?.value || "").trim(),
    name: (document.getElementById("courseName")?.value || "").trim(),
    sks: Number(document.getElementById("courseSks")?.value || 3),
    grade: document.getElementById("courseGrade")?.value || "B",
  };
  if (!payload.name) {
    showToast("Nama mata kuliah wajib diisi.", "error");
    return;
  }
  try {
    const data = await callApi("save_course", payload);
    applyWorkspacePayload(data);
    closeKhsModal();
    updateChromeUi();
    await renderCurrentView();
    showToast("Mata kuliah tersimpan.", "success");
  } catch (err) {
    showToast(err.message, "error");
  }
}
async function deleteCourseItem(courseId) {
  try {
    const data = await callApi("delete_course", { id: Number(courseId) });
    applyWorkspacePayload(data);
    updateChromeUi();
    await renderCurrentView();
    showToast("Mata kuliah dihapus.", "info");
  } catch (err) {
    showToast(err.message, "error");
  }
}
async function resetDemoData() {
  if (!window.confirm("Hapus seluruh mata kuliah di perangkat ini?")) return;
  try {
    const data = await callApi("clear_courses", {});
    applyWorkspacePayload(data);
    updateChromeUi();
    await renderCurrentView();
    showToast("Semua nilai telah dibersihkan.", "info");
  } catch (err) {
    showToast(err.message, "error");
  }
}
function openProfileModal() {
  const modal = document.getElementById("profileModal");
  if (!modal) {
    showToast("Modal profil belum termuat.", "error");
    return;
  }
  document.getElementById("profileNameInput").value = String(
    appState.student.student_name ?? "",
  ).trim();
  document.getElementById("profileEmailInput").value =
    appState.student.email || "";
  document.getElementById("profilePhoneInput").value =
    appState.student.phone || "";
  document.getElementById("profileNoteInput").value =
    appState.student.nim_or_note || "";
  document.getElementById("profileTargetSksInput").value = String(
    appState.student.target_sks || 144,
  );
  modal.classList.remove("hidden");
  refreshLucideIcons();
}
function closeProfileModal() {
  document.getElementById("profileModal")?.classList.add("hidden");
}
async function handleProfileSave(event) {
  event.preventDefault();
  const payload = {
    student_name: (
      document.getElementById("profileNameInput")?.value || ""
    ).trim(),
    email: (document.getElementById("profileEmailInput")?.value || "").trim(),
    phone: (document.getElementById("profilePhoneInput")?.value || "").trim(),
    nim_or_note: (
      document.getElementById("profileNoteInput")?.value || ""
    ).trim(),
    target_sks: Number(
      document.getElementById("profileTargetSksInput")?.value || 144,
    ),
  };
  try {
    const data = await callApi("save_profile", payload);
    applyWorkspacePayload(data);
    closeProfileModal();
    updateChromeUi();
    await renderCurrentView();
    showToast("Profil & target SKS tersimpan.", "success");
  } catch (err) {
    showToast(err.message, "error");
  }
}
function openProModal() {}
function closeProModal() {
  document.getElementById("proModal")?.classList.add("hidden");
}
async function activateProPlan() {}
async function resetToTrialPlan() {}
function bindGlobalActions() {
  window.logoutAccount = logoutAccount;
  window.switchPage = switchPage;
  window.selectActiveSemester = selectActiveSemester;
  window.toggleHideGpa = toggleHideGpa;
  window.setGradeDonutMode = setGradeDonutMode;
  window.addSimCourse = addSimCourse;
  window.startEditSimCourse = startEditSimCourse;
  window.cancelEditSimCourse = cancelEditSimCourse;
  window.updateSimCourse = updateSimCourse;
  window.saveInlineSimCourseEdit = saveInlineSimCourseEdit;
  window.removeSimCourse = removeSimCourse;
  window.clearSimCourses = clearSimCourses;
  window.getSimSem7Projection = getSimSem7Projection;
  window.syncTargetSimulatorFromSimCourses = syncTargetSimulatorFromSimCourses;
  window.handleSimSem7FormSubmit = handleSimSem7FormSubmit;
  window.syncSimPromoteButtonState = syncSimPromoteButtonState;
  window.promoteSimCoursesToTranscript = promoteSimCoursesToTranscript;
  window.renderSimSem7 = renderSimSem7;
  window.exportWorkspaceBackup = exportWorkspaceBackup;
  window.triggerImportWorkspaceBackup = triggerImportWorkspaceBackup;
  window.handleImportWorkspaceFile = handleImportWorkspaceFile;
  window.openKhsModal = openKhsModal;
  window.openEditCourseModal = openEditCourseModal;
  window.closeKhsModal = closeKhsModal;
  window.switchKhsTab = switchKhsTab;
  window.handleManualCourseSubmit = handleManualCourseSubmit;
  window.deleteCourseItem = deleteCourseItem;
  window.resetDemoData = resetDemoData;
  window.openProfileModal = openProfileModal;
  window.closeProfileModal = closeProfileModal;
  window.handleProfileSave = handleProfileSave;
  window.openProModal = openProModal;
  window.closeProModal = closeProModal;
  window.activateProPlan = activateProPlan;
  window.resetToTrialPlan = resetToTrialPlan;
  window.toggleMarkRetake = toggleMarkRetake;
  window.setRetakeDraft = setRetakeDraft;
  window.applyRetakeSimulation = applyRetakeSimulation;
  window.applySuggestedTargetGpa = applySuggestedTargetGpa;
  window.recalculateTargetSimulator = recalculateTargetSimulator;
  window.recalculateHomeSem7Simulation = recalculateHomeSem7Simulation;
  window.answerRetakeConfirmation = answerRetakeConfirmation;
  window.resetRetakeConfirmations = resetRetakeConfirmations;
  window.linkRetakeCourse = linkRetakeCourse;
  window.handleTranscriptFilterChange = handleTranscriptFilterChange;
  window.handleReflectionSemesterChange = handleReflectionSemesterChange;
  window.saveReflectionNote = saveReflectionNote;
  document.addEventListener("click", (event) => {
    const logoutTrigger = event.target.closest('[onclick*="logoutAccount"]');
    if (logoutTrigger) {
      event.preventDefault();
      logoutAccount();
    }
    const exportTrigger = event.target.closest(
      '#exportBackupBtn, [data-action="export-backup"]',
    );
    if (exportTrigger && !exportTrigger.getAttribute("onclick")) {
      event.preventDefault();
      exportWorkspaceBackup();
    }
    const importTrigger = event.target.closest(
      '#importBackupBtn, [data-action="import-backup"]',
    );
    if (importTrigger && !importTrigger.getAttribute("onclick")) {
      event.preventDefault();
      triggerImportWorkspaceBackup();
    }
  });
}
async function initStudiKhsApp() {
  bindGlobalActions();
  ensureSimCoursesState();
  const code = getSavedAccessCode();
  if (!code) {
    window.location.replace("login.html");
    return;
  }
  try {
    await loadModalTemplates();
    const data = await callApi("bootstrap", null, code);
    applyWorkspacePayload(data);
    updateChromeUi();
    await renderCurrentView();
  } catch (err) {
    console.error("Gagal memuat workspace:", err);
    const summaryEl = document.getElementById("oneLineSummary");
    if (summaryEl)
      summaryEl.textContent = `Gagal memuat: ${err.message || "Periksa server & file views"}`;
    showToast(err.message || "Gagal memuat workspace.", "error");
  }
}
document.addEventListener("DOMContentLoaded", initStudiKhsApp);
