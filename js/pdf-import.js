if (window.pdfjsLib && window.pdfjsLib.GlobalWorkerOptions) {
  window.pdfjsLib.GlobalWorkerOptions.workerSrc =
    "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
}

let parsedPdfBuffer = [];

function normalizeGradeToken(raw) {
  const cleaned = String(raw || "")
    .trim()
    .toUpperCase();
  return GRADE_ORDER.includes(cleaned) ? cleaned : null;
}

function parseCoursesFromRawText(rawText, defaultSemester = 1) {
  const lines = String(rawText || "")
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  const results = [];
  const seenKeys = new Set();

  // Cocokkan pola: [Kode Matkul] [Nama Matkul] [Nilai Huruf] [Angka Mutu opsional] [SKS]
  const coursePattern =
    /\b([A-Z]{1,4}\d{3,8})\s+(.+?)\s+(A\+|A-|A|B\+|B-|B|C\+|C|D|E)(?:\s+\d+[.,]\d+)?\s+(\d{1,2})\b/gi;

  lines.forEach((line) => {
    coursePattern.lastIndex = 0;
    let match;
    while ((match = coursePattern.exec(line)) !== null) {
      const code = match[1].trim().toUpperCase();
      let name = match[2]
        .replace(/^[\|\s:-]+|[\|\s:-]+$/g, "")
        .replace(/\s{2,}/g, " ")
        .trim();
      const grade = normalizeGradeToken(match[3]);
      const sks = Number(match[4]);

      if (!grade || !name || name.length < 2 || sks < 1 || sks > 24) continue;

      const dedupKey = `${code}|${name}|${sks}|${grade}`;
      if (seenKeys.has(dedupKey)) continue;
      seenKeys.add(dedupKey);

      results.push({
        semester: defaultSemester,
        code,
        name,
        sks,
        grade,
      });
    }
  });

  return results;
}

async function handlePdfFileUpload(event) {
  const file = event.target.files?.[0];
  const statusEl = document.getElementById("pdfStatusText");
  if (!file) return;

  if (!window.pdfjsLib) {
    showToast("Library PDF.js belum termuat.", "error");
    return;
  }

  const semInput = document.getElementById("pdfDefaultSem");
  const defaultSem = Math.max(1, Math.min(14, Number(semInput?.value) || 1));

  if (statusEl) statusEl.textContent = "Membaca PDF...";

  try {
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
        const yBucket = Math.round(rawY / 4) * 4;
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

    if (!combinedText.trim()) {
      if (statusEl) statusEl.textContent = "PDF tanpa teks";
      showToast(
        "PDF tidak mengandung lapisan teks. Gunakan impor teks manual di bawah.",
        "info",
      );
      return;
    }

    parsedPdfBuffer = parseCoursesFromRawText(combinedText, defaultSem);
    renderPdfPreviewList();

    if (statusEl) {
      statusEl.textContent = `${parsedPdfBuffer.length} matkul terbaca`;
    }

    if (parsedPdfBuffer.length === 0) {
      showToast(
        "Teks PDF terbaca, tapi belum ada baris cocok otomatis. Gunakan impor teks manual di bawah.",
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
    showToast("Gagal membaca file PDF. Cek Console untuk detailnya.", "error");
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
