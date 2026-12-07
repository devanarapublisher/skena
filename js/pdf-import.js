if (window.pdfjsLib && window.pdfjsLib.GlobalWorkerOptions) {
  window.pdfjsLib.GlobalWorkerOptions.workerSrc =
    "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
}

let parsedPdfBuffer = [];

const VALID_GRADES = ["A+", "A-", "A", "B+", "B-", "B", "C+", "C", "D", "E"];
const STOP_CODES = new Set([
  "SKS",
  "IPS",
  "IPK",
  "NIM",
  "NIDN",
  "NIP",
  "KHS",
  "USNI",
  "SIAKAD",
  "LULUS",
  "JUMLAH",
  "NILAI",
  "KODE",
  "BOBOT",
  "SEMESTER",
  "FAKULTAS",
]);

function normalizeGradeToken(raw) {
  const cleaned = String(raw || "")
    .trim()
    .toUpperCase();
  return VALID_GRADES.includes(cleaned) ? cleaned : null;
}

function detectSemesterFromText(text, fallbackSem) {
  const m = String(text || "").match(/\bSEMESTER\s*[:\-]?\s*(\d{1,2})\b/i);
  if (!m) return fallbackSem;
  const num = Number(m[1]);
  return num >= 1 && num <= 14 ? num : fallbackSem;
}

function extractCourseFromLine(line, semester) {
  const cleanLine = String(line || "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleanLine || cleanLine.length < 6) return null;

  // Abaikan baris ringkasan / header / tanda tangan
  if (
    /^(hm\b|nm\b|kn\b|nilai akhir|jumlah|indeks prestasi|beban sks|judul skripsi|keterangan|no\b|nama\b|nim\b|program studi\b|jakarta\b|rektor\b|wakil rektor\b|ketua prodi\b|https?:\/\/)/i.test(
      cleanLine,
    )
  ) {
    return null;
  }

  // Cari kandidat nilai huruf (prioritaskan yang diikuti angka desimal AM/NM seperti 3.70 atau 0.00)
  const gradeWithDecimalMatch = cleanLine.match(
    /\b(A\+|A-|A|B\+|B-|B|C\+|C|D|E)\s+\d+[.,]\d+\b/i,
  );
  const anyGradeMatch = cleanLine.match(/\b(A\+|A-|A|B\+|B-|B|C\+|C|D|E)\b/i);

  const chosenGradeRaw = gradeWithDecimalMatch?.[1] || anyGradeMatch?.[1];
  const grade = normalizeGradeToken(chosenGradeRaw);
  if (!grade) return null;

  // Cari kode mata kuliah (misal TI113001, T12306, FT4308, UN192002)
  const codeCandidates = Array.from(
    cleanLine.matchAll(/\b([A-Z]{1,5}[-_]?\d{2,8})\b/gi),
  )
    .map((m) => m[1].toUpperCase())
    .filter(
      (tok) => !STOP_CODES.has(tok) && /[A-Z]/i.test(tok) && /\d/.test(tok),
    );

  if (codeCandidates.length === 0) return null;
  const code = codeCandidates[0];

  // Ambil angka bulat (1-24) yang bukan desimal
  const intMatches = Array.from(
    cleanLine.matchAll(/(?<![0-9.,])(\d{1,2})(?![0-9.,])/g),
  ).map((m) => ({
    val: Number(m[1]),
    index: m.index ?? 0,
  }));

  // Saring angka SKS valid (1..24); jika ada banyak angka, abaikan nomor urut di awal jika ada angka SKS di tengah/kanan
  const validInts = intMatches.filter((x) => x.val >= 1 && x.val <= 24);
  if (validInts.length === 0) return null;

  let sks = validInts[0].val;
  if (validInts.length >= 2) {
    // Pada format KHS: [No] ... [Kode] [SKS] [HM] [NM] [KN] -> angka SKS biasanya muncul setelah kode atau sebelum nilai
    const afterCode = validInts.find(
      (x) => x.index > cleanLine.toUpperCase().indexOf(code),
    );
    sks = afterCode ? afterCode.val : validInts[validInts.length - 1].val;
  }

  // Bersihkan nama mata kuliah
  let name = cleanLine
    .replace(new RegExp(`\\b${escapeRegExp(code)}\\b`, "gi"), " ")
    .replace(/\b(A\+|A-|A|B\+|B-|B|C\+|C|D|E)\b/gi, " ")
    .replace(/\b\d+[.,]\d+\b/g, " ")
    .replace(/(?<![0-9.,])\d{1,3}(?![0-9.,])/g, " ")
    .replace(/\b(LULUS|TIDAK LULUS)\b/gi, " ")
    .replace(/[|]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  // Buang tanda baca berlebih di pinggir
  name = name.replace(/^[\s\-–—:.,;()]+|[\s\-–—:.,;()]+$/g, "").trim();

  // Jika ada tanda kurung seperti "Data Analyst (Teknik)", pertahankan isi kurungnya
  if (!name || name.length < 3 || !/[A-Za-z]{2,}/.test(name)) {
    return null;
  }

  return {
    semester,
    code,
    name,
    sks,
    grade,
  };
}

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parseCoursesFromRawText(rawText, defaultSemester = 1) {
  const detectedSem = detectSemesterFromText(rawText, defaultSemester);
  const lines = String(rawText || "")
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  const results = [];
  const seenKeys = new Set();

  for (let i = 0; i < lines.length; i++) {
    // Coba baca baris tunggal, dan jika gagal coba gabung dengan baris berikutnya (untuk nama matkul 2 baris)
    const candidates = [
      lines[i],
      i + 1 < lines.length ? `${lines[i]} ${lines[i + 1]}` : null,
    ].filter(Boolean);

    let parsed = null;
    for (const cand of candidates) {
      parsed = extractCourseFromLine(cand, detectedSem);
      if (parsed) break;
    }

    if (!parsed) continue;

    const key = `${parsed.semester}|${parsed.code}|${parsed.name.toLowerCase()}|${parsed.sks}|${parsed.grade}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    results.push(parsed);
  }

  return results;
}

async function extractTextFromPdfFile(file) {
  const arrayBuffer = await file.arrayBuffer();
  const pdfDoc = await window.pdfjsLib.getDocument({ data: arrayBuffer })
    .promise;
  let combinedText = "";

  for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
    const page = await pdfDoc.getPage(pageNum);
    const textContent = await page.getTextContent();

    const rowsByY = new Map();
    textContent.items.forEach((item) => {
      if (!item.str || !item.str.trim()) return;
      const rawY = Array.isArray(item.transform) ? item.transform[5] : 0;
      const yBucket = Math.round(rawY / 5) * 5;
      if (!rowsByY.has(yBucket)) rowsByY.set(yBucket, []);
      rowsByY.get(yBucket).push({
        x: Array.isArray(item.transform) ? item.transform[4] : 0,
        str: item.str.trim(),
      });
    });

    const sortedRows = Array.from(rowsByY.entries())
      .sort((a, b) => b[0] - a[0])
      .map(([, items]) =>
        items
          .sort((a, b) => a.x - b.x)
          .map((it) => it.str)
          .join(" "),
      );

    combinedText += sortedRows.join("\n") + "\n";
  }

  return combinedText;
}

async function handlePdfFileUpload(event) {
  const files = Array.from(event.target.files || []);
  const statusEl = document.getElementById("pdfStatusText");
  if (files.length === 0) return;

  if (!window.pdfjsLib) {
    showToast("Library PDF.js belum termuat.", "error");
    return;
  }

  const semInput = document.getElementById("pdfDefaultSem");
  const fallbackSem = Math.max(1, Math.min(14, Number(semInput?.value) || 1));

  if (statusEl) statusEl.textContent = `Membaca ${files.length} PDF...`;

  try {
    let aggregated = [];
    let hasAnyTextLayer = false;

    for (const file of files) {
      const rawText = await extractTextFromPdfFile(file);
      if (rawText.trim()) hasAnyTextLayer = true;
      const items = parseCoursesFromRawText(rawText, fallbackSem);
      aggregated = aggregated.concat(items);
    }

    if (!hasAnyTextLayer) {
      if (statusEl) statusEl.textContent = "PDF hasil scan";
      showToast(
        "PDF tidak memiliki lapisan teks (hasil scan). Gunakan Impor Teks Manual di bawah.",
        "info",
      );
      return;
    }

    parsedPdfBuffer = aggregated;
    if (semInput && parsedPdfBuffer.length > 0) {
      semInput.value = String(parsedPdfBuffer[0].semester);
    }

    renderPdfPreviewList();

    if (statusEl) {
      statusEl.textContent = `${parsedPdfBuffer.length} matkul terbaca`;
    }

    if (parsedPdfBuffer.length === 0) {
      showToast(
        "Teks PDF terbaca, tetapi tidak ada baris mata kuliah yang cocok. Silakan gunakan Impor Teks Manual.",
        "info",
      );
    } else {
      showToast(
        `${parsedPdfBuffer.length} mata kuliah terdeteksi. Periksa lalu klik Simpan Hasil PDF.`,
        "success",
      );
    }
  } catch (err) {
    console.error("PDF import error:", err);
    if (statusEl) statusEl.textContent = "Gagal baca PDF";
    showToast("Gagal membaca PDF. Cek Console untuk detail.", "error");
  }
}

function renderPdfPreviewList() {
  const wrapper = document.getElementById("pdfPreviewWrapper");
  const countEl = document.getElementById("pdfPreviewCount");
  const listEl = document.getElementById("pdfPreviewList");
  if (!wrapper || !countEl || !listEl) return;

  if (parsedPdfBuffer.length === 0) {
    wrapper.classList.add("hidden");
    listEl.innerHTML = "";
    return;
  }

  wrapper.classList.remove("hidden");
  countEl.textContent = `${parsedPdfBuffer.length} mata kuliah terdeteksi`;

  listEl.innerHTML = parsedPdfBuffer
    .map(
      (item, idx) => `
      <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-sageCanvas border border-slate-100">
        <div class="min-w-0">
          <p class="font-bold text-slate-800 truncate">${escapeHtml(item.name)}</p>
          <p class="text-[10px] text-slate-500">Sem ${item.semester} • ${escapeHtml(
            item.code || "Tanpa Kode",
          )} • ${item.sks} SKS</p>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <span class="px-2 py-0.5 rounded-lg bg-emeraldSoft text-emeraldDark font-extrabold text-[11px]">${
            item.grade
          }</span>
          <button type="button" onclick="removePdfPreviewItem(${idx})" class="text-rose-600 hover:underline text-[10px] font-bold cursor-pointer">Hapus</button>
        </div>
      </div>
    `,
    )
    .join("");
}

function removePdfPreviewItem(index) {
  parsedPdfBuffer.splice(index, 1);
  renderPdfPreviewList();
}

function clearPdfPreview() {
  parsedPdfBuffer = [];
  const fileInput = document.getElementById("pdfTranscriptInput");
  const statusEl = document.getElementById("pdfStatusText");
  if (fileInput) fileInput.value = "";
  if (statusEl) statusEl.textContent = "Siap upload";
  renderPdfPreviewList();
}

async function saveParsedPdfCourses() {
  if (parsedPdfBuffer.length === 0) {
    showToast("Tidak ada data PDF untuk disimpan.", "info");
    return;
  }

  try {
    setSyncBusy(true, "Menyimpan PDF...");
    const data = await callApi("bulk_add_courses", {
      courses: parsedPdfBuffer,
    });
    applyWorkspaceData(data);
    clearPdfPreview();
    closeKhsModal();
    renderAll();
    showToast(
      `${data.inserted_count || 0} mata kuliah tersimpan ke database.`,
      "success",
    );
  } catch (err) {
    showToast(err.message || "Gagal menyimpan hasil PDF.", "error");
  } finally {
    setSyncBusy(false);
  }
}
