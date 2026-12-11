if (window.pdfjsLib && window.pdfjsLib.GlobalWorkerOptions) {
  window.pdfjsLib.GlobalWorkerOptions.workerSrc =
    "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
}
let parsedPdfCourses = [];

function normalizePdfGrade(raw) {
  const cleaned = String(raw || "")
    .trim()
    .toUpperCase();
  if (typeof GRADE_ORDER !== "undefined" && GRADE_ORDER.includes(cleaned)) {
    return cleaned;
  }
  const map = {
    "A+": "A+",
    A: "A",
    "A-": "A-",
    AB: "A-",
    "B+": "B+",
    B: "B",
    "B-": "B-",
    BC: "B-",
    "C+": "C+",
    C: "C",
    D: "D",
    E: "E",
  };
  return map[cleaned] || "B";
}

function detectSemesterFromLines(lines, fallbackSem = 1) {
  for (const line of lines) {
    const m = String(line || "").match(/\bSEMESTER\b[^0-9]{0,10}(\d{1,2})\b/i);
    if (m && Number(m[1]) >= 1 && Number(m[1]) <= 14) {
      return Number(m[1]);
    }
  }
  return fallbackSem;
}

function hasGradeToken(line) {
  return /(?:^|\s)(A\+|A-|A|B\+|B-|B|C\+|C|D|E)(?=\s|$)/i.test(
    String(line || ""),
  );
}

function mergeBrokenTableLines(lines) {
  const merged = [];
  const codeOnlyOrTailRegex =
    /^(?:[A-Z]{1,4}\d{3,7}|[1-9]|1[0-9]|20|A\+|A-|A|B\+|B-|B|C\+|C|D|E|\d+[.,]\d{1,2}|LULUS|TIDAK LULUS|\s)+$/i;

  for (const raw of lines) {
    const line = String(raw || "")
      .replace(/\s+/g, " ")
      .trim();
    if (!line) continue;

    if (
      merged.length > 0 &&
      !hasGradeToken(merged[merged.length - 1]) &&
      !line.match(/^\d{1,2}\s+[A-Z]{1,4}\d{3,}/i) &&
      (codeOnlyOrTailRegex.test(line) || line.length < 35)
    ) {
      merged[merged.length - 1] = `${merged[merged.length - 1]} ${line}`.trim();
    } else {
      merged.push(line);
    }
  }

  return merged;
}

function parseUsniCourseLine(rawLine, defaultSemester = 1) {
  const line = String(rawLine || "")
    .replace(/\s+/g, " ")
    .trim();
  if (!line || line.length < 5) return null;

  if (
    /^(NO\.?|NAMA MATA KULIAH|KODE|SKS|HM|NM|KN|KET|JUMLAH|INDEKS PRESTASI|BEBAN SKS|KARTU HASIL STUDI|UNIVERSITAS|PROGRAM STUDI|NIM|NAMA|PEMBIMBING|FAKULTAS|KAMPUS)/i.test(
      line,
    )
  ) {
    return null;
  }

  // Cari kode MK (misal FT192003, TI113001, T1153025, UN9201)
  const codeMatch = line.match(/\b([A-Z]{1,4}\d{3,7})\b/i);
  if (!codeMatch) return null;

  const code = codeMatch[1].toUpperCase().trim();
  const codeIdx = codeMatch.index;
  const beforeCode = line
    .slice(0, codeIdx)
    .replace(/^\d{1,2}\s+/, "")
    .trim();
  const afterCode = line.slice(codeIdx + codeMatch[0].length).trim();

  // Cari huruf mutu (A+, A, A-, B+, B, B-, C+, C, D, E)
  const gradeMatch = afterCode.match(
    /(?:^|\s)(A\+|A-|A|B\+|B-|B|C\+|C|D|E)(?=\s|$)/i,
  );
  if (!gradeMatch) return null;

  const grade = normalizePdfGrade(gradeMatch[1]);

  // Prioritaskan angka SKS (1-20, termasuk 12) tepat sebelum huruf mutu
  const beforeGrade = afterCode.slice(0, gradeMatch.index).trim();
  const sksMatch = beforeGrade.match(/(?:^|\s)(20|1\d|[1-9])(?=\s|$)/);
  const sks = sksMatch ? Number(sksMatch[1]) : 3;

  const name = beforeCode.replace(/\s{2,}/g, " ").trim();
  if (!name || name.length < 2) return null;

  return {
    semester: defaultSemester,
    code,
    name,
    sks,
    grade,
  };
}

function parseLinesToCourses(lines, defaultSemester = 1) {
  const detectedSem = detectSemesterFromLines(lines, defaultSemester);
  const merged = mergeBrokenTableLines(lines);
  const results = [];
  const seenCodes = new Set();

  for (const rawLine of merged) {
    const parsed = parseUsniCourseLine(rawLine, detectedSem);
    if (parsed) {
      const key = `${parsed.semester}-${parsed.code}-${parsed.name.toLowerCase()}`;
      if (!seenCodes.has(key)) {
        seenCodes.add(key);
        results.push(parsed);
      }
    }
  }

  return results;
}

function renderPdfPreviewTable() {
  const container = document.getElementById("pdfPreviewContainer");
  const saveBtn = document.getElementById("importPdfSaveBtn");
  if (!container) return;

  if (!parsedPdfCourses.length) {
    container.innerHTML = `
      <div class="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
        Belum ada baris mata kuliah yang terdeteksi otomatis. Kamu tetap bisa input manual lewat tab <strong>Input Manual</strong>.
      </div>
    `;
    if (saveBtn) saveBtn.disabled = true;
    return;
  }

  const gradeOptions = (
    typeof GRADE_ORDER !== "undefined"
      ? GRADE_ORDER
      : ["A+", "A", "A-", "B+", "B", "B-", "C+", "C", "D", "E"]
  )
    .map((g) => `<option value="${g}">${g}</option>`)
    .join("");

  container.innerHTML = `
    <div class="flex items-center justify-between text-xs font-bold text-slate-700">
      <span>Terdeteksi ${parsedPdfCourses.length} Mata Kuliah</span>
      <span class="text-[11px] text-slate-500">Cek &amp; sesuaikan sebelum simpan</span>
    </div>
    <div class="max-h-60 overflow-y-auto rounded-2xl border border-slate-200 divide-y divide-slate-100">
      ${parsedPdfCourses
        .map(
          (item, idx) => `
          <div class="p-2.5 flex flex-wrap sm:flex-nowrap items-center gap-2 text-xs bg-white">
            <input
              type="number"
              min="1"
              max="14"
              value="${item.semester}"
              onchange="updatePdfDraft(${idx}, 'semester', Number(this.value))"
              title="Semester"
              class="w-14 px-2 py-1.5 rounded-lg border border-slate-200 font-bold tabular-nums"
            />
            <input
              type="text"
              value="${escapeHtml(item.name)}"
              onchange="updatePdfDraft(${idx}, 'name', this.value)"
              class="flex-1 min-w-[150px] px-2.5 py-1.5 rounded-lg border border-slate-200 font-semibold"
            />
            <input
              type="number"
              min="1"
              max="24"
              value="${item.sks}"
              onchange="updatePdfDraft(${idx}, 'sks', Number(this.value))"
              title="SKS"
              class="w-14 px-2 py-1.5 rounded-lg border border-slate-200 font-bold tabular-nums"
            />
            <select
              onchange="updatePdfDraft(${idx}, 'grade', this.value)"
              class="px-2 py-1.5 rounded-lg border border-slate-200 font-extrabold bg-white"
            >
              ${gradeOptions.replace(`value="${item.grade}"`, `value="${item.grade}" selected`)}
            </select>
            <button
              type="button"
              onclick="removePdfDraft(${idx})"
              title="Hapus baris"
              class="p-1.5 rounded-lg hover:bg-rose-50 text-slate-400 hover:text-rose-600 cursor-pointer"
            >
              <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
            </button>
          </div>
        `,
        )
        .join("")}
    </div>
  `;

  if (saveBtn) saveBtn.disabled = false;
  if (typeof refreshLucideIcons === "function") refreshLucideIcons();
}

function updatePdfDraft(index, field, value) {
  if (!parsedPdfCourses[index]) return;
  if (field === "semester")
    parsedPdfCourses[index].semester = Math.max(1, Number(value || 1));
  else if (field === "sks")
    parsedPdfCourses[index].sks = Math.max(1, Number(value || 3));
  else if (field === "grade")
    parsedPdfCourses[index].grade = normalizePdfGrade(value);
  else if (field === "name")
    parsedPdfCourses[index].name = String(value || "").trim();
}

function removePdfDraft(index) {
  parsedPdfCourses.splice(index, 1);
  renderPdfPreviewTable();
}

async function extractTextFromPdfFile(file) {
  if (!window.pdfjsLib) {
    throw new Error("Library PDF.js belum termuat.");
  }

  if (
    window.pdfjsLib.GlobalWorkerOptions &&
    !window.pdfjsLib.GlobalWorkerOptions.workerSrc
  ) {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc =
      "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
  }

  const buffer = await file.arrayBuffer();
  const pdf = await window.pdfjsLib.getDocument({ data: buffer }).promise;
  const lines = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();

    const rowMap = new Map();
    for (const item of content.items) {
      if (!("str" in item) || !String(item.str || "").trim()) continue;
      const x = Array.isArray(item.transform)
        ? Number(item.transform[4] || 0)
        : 0;
      const y = Array.isArray(item.transform)
        ? Math.round(Number(item.transform[5] || 0))
        : 0;

      let matchedY = null;
      for (const existingY of rowMap.keys()) {
        if (Math.abs(existingY - y) <= 9) {
          matchedY = existingY;
          break;
        }
      }

      const keyY = matchedY !== null ? matchedY : y;
      if (!rowMap.has(keyY)) rowMap.set(keyY, []);
      rowMap.get(keyY).push({ x, str: String(item.str).trim() });
    }

    const sortedRows = Array.from(rowMap.entries()).sort((a, b) => b[0] - a[0]);
    for (const [, items] of sortedRows) {
      items.sort((a, b) => a.x - b.x);
      const lineText = items
        .map((i) => i.str)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      if (lineText) lines.push(lineText);
    }
  }

  return lines;
}

async function handlePdfFileChange(event) {
  const file = event?.target?.files?.[0];
  const label = document.getElementById("pdfFileNameLabel");
  if (!file) return;

  if (label) label.textContent = `Membaca: ${file.name}...`;
  parsedPdfCourses = [];

  try {
    const lines = await extractTextFromPdfFile(file);
    const activeSem =
      typeof appState !== "undefined" && appState.activeSemester
        ? Number(appState.activeSemester)
        : 1;
    parsedPdfCourses = parseLinesToCourses(lines, activeSem);
    if (label) {
      label.textContent = `File: ${file.name} (${parsedPdfCourses.length} MK terbaca)`;
    }
    renderPdfPreviewTable();
  } catch (err) {
    if (label) label.textContent = "";
    parsedPdfCourses = [];
    renderPdfPreviewTable();
    showToast(err.message || "Gagal membaca file PDF.", "error");
  }
}

async function confirmImportPdfCourses() {
  const validItems = parsedPdfCourses.filter(
    (c) => c && String(c.name || "").trim(),
  );
  if (!validItems.length) {
    showToast("Tidak ada mata kuliah valid untuk disimpan.", "error");
    return;
  }

  try {
    const latestData = await callApi("import_courses", { courses: validItems });
    if (latestData && typeof applyWorkspacePayload === "function") {
      applyWorkspacePayload(latestData);
    }

    parsedPdfCourses = [];
    const fileInput = document.getElementById("khsPdfInput");
    if (fileInput) fileInput.value = "";
    const label = document.getElementById("pdfFileNameLabel");
    if (label) label.textContent = "";
    const preview = document.getElementById("pdfPreviewContainer");
    if (preview) preview.innerHTML = "";

    closeKhsModal();
    updateChromeUi();
    await renderCurrentView();
    showToast(
      `${validItems.length} mata kuliah dari PDF berhasil disimpan.`,
      "success",
    );
  } catch (err) {
    showToast(err.message || "Gagal menyimpan hasil impor PDF.", "error");
  }
}

window.handlePdfFileChange = handlePdfFileChange;
window.confirmImportPdfCourses = confirmImportPdfCourses;
window.updatePdfDraft = updatePdfDraft;
window.removePdfDraft = removePdfDraft;
