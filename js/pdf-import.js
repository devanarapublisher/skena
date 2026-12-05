let parsedPdfCourses = [];

if (window.pdfjsLib && window.pdfjsLib.GlobalWorkerOptions) {
  window.pdfjsLib.GlobalWorkerOptions.workerSrc =
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
}

function clearPdfPreview() {
  parsedPdfCourses = [];
  const fileInput = document.getElementById('pdfTranscriptInput');
  const statusEl = document.getElementById('pdfStatusText');
  const wrapEl = document.getElementById('pdfPreviewWrapper');
  const listEl = document.getElementById('pdfPreviewList');

  if (fileInput) fileInput.value = '';
  if (statusEl) statusEl.textContent = 'Siap upload';
  if (listEl) listEl.innerHTML = '';
  if (wrapEl) wrapEl.classList.add('hidden');
}

async function extractTextFromPdfFile(file) {
  const buffer = await file.arrayBuffer();
  const pdf = await window.pdfjsLib.getDocument({ data: buffer }).promise;
  const lines = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const textContent = await page.getTextContent();

    // Kelompokkan item teks berdasarkan koordinat Y (baris yang sama)
    const rowMap = new Map();
    for (const item of textContent.items) {
      if (!item.str || !item.str.trim()) continue;
      const yKey = Math.round(item.transform[5] / 4) * 4;
      if (!rowMap.has(yKey)) rowMap.set(yKey, []);
      rowMap.get(yKey).push({
        x: item.transform[4],
        str: item.str.trim()
      });
    }

    const sortedYs = [...rowMap.keys()].sort((a, b) => b - a);
    for (const y of sortedYs) {
      const rowItems = rowMap.get(y).sort((a, b) => a.x - b.x);
      const lineText = rowItems.map(i => i.str).join(' ').replace(/\s+/g, ' ').trim();
      if (lineText) lines.push(lineText);
    }
  }

  return lines;
}

function parseTranscriptLines(lines, defaultSem = 1) {
  const results = [];
  let currentSem = Number(defaultSem) || 1;
  const gradePattern = /\b(A\+|B\+|A|B|C|D|E)\b/i;
  const codePattern = /\b([A-Z]{2,5}\s*[-_]?\s*\d{2,4})\b/i;

  for (const rawLine of lines) {
    // Deteksi penanda semester jika ada di teks PDF
    const semMatch = rawLine.match(/\bsemester\s*(?:ke-?)?\s*(\d{1,2})\b/i);
    if (semMatch) {
      const foundSem = Number(semMatch[1]);
      if (foundSem >= 1 && foundSem <= 14) {
        currentSem = foundSem;
      }
    }

    const gradeMatch = rawLine.match(gradePattern);
    if (!gradeMatch) continue;

    const grade = gradeMatch[1].toUpperCase();
    if (GRADE_POINTS[grade] === undefined) continue;

    // Cari angka SKS (1-6) yang berdiri sendiri di baris
    const sksMatches = [...rawLine.matchAll(/\b([1-6])\b/g)].map(m => Number(m[1]));
    if (!sksMatches.length) continue;

    // Ambil SKS terakhir sebelum nilai huruf jika memungkinkan
    const gradeIdx = rawLine.toUpperCase().lastIndexOf(grade);
    const beforeGrade = rawLine.slice(0, gradeIdx);
    const beforeSks = [...beforeGrade.matchAll(/\b([1-6])\b/g)].map(m => Number(m[1]));
    const sks = beforeSks.length ? beforeSks[beforeSks.length - 1] : sksMatches[0];

    const codeMatch = rawLine.match(codePattern);
    const code = codeMatch ? codeMatch[1].replace(/\s+/g, '').toUpperCase() : '';

    // Bersihkan nama mata kuliah dari nomor urut, kode, SKS, dan nilai
    let name = rawLine
      .replace(/^\d{1,2}[\.\)]\s*/, '')
      .replace(codeMatch ? codeMatch[0] : '', '')
      .replace(new RegExp(`\\b${sks}\\b`, 'g'), ' ')
      .replace(new RegExp(`\\b${grade.replace('+', '\\+')}\\b`, 'i'), ' ')
      .replace(/\b(\d{1,2}\.\d{1,2})\b/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (name.length < 3) continue;

    results.push({
      sem: currentSem,
      code,
      name,
      sks,
      grade
    });
  }

  return results;
}

async function handlePdfFileUpload(event) {
  const file = event.target.files?.[0];
  if (!file) return;

  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  if (!isPdf) {
    showToast('Harap pilih file berformat PDF (.pdf).');
    clearPdfPreview();
    return;
  }

  const statusEl = document.getElementById('pdfStatusText');
  const defaultSem = Number(document.getElementById('pdfDefaultSem')?.value) || 1;

  if (!window.pdfjsLib) {
    showToast('Pustaka pembaca PDF belum termuat. Cek koneksi internet.');
    return;
  }

  try {
    if (statusEl) statusEl.textContent = 'Membaca PDF...';
    const lines = await extractTextFromPdfFile(file);
    parsedPdfCourses = parseTranscriptLines(lines, defaultSem);

    if (statusEl) {
      statusEl.textContent = `${parsedPdfCourses.length} matkul ditemukan`;
    }

    renderPdfPreviewList();
    if (!parsedPdfCourses.length) {
      showToast('Teks matkul tidak otomatis terdeteksi. Coba ketik/tempel di kolom teks di bawah.');
    }
  } catch (err) {
    console.error('PDF parse error:', err);
    if (statusEl) statusEl.textContent = 'Gagal baca PDF';
    showToast('File PDF tidak dapat dibaca (mungkin hasil scan gambar).');
  }
}

function renderPdfPreviewList() {
  const wrapEl = document.getElementById('pdfPreviewWrapper');
  const countEl = document.getElementById('pdfPreviewCount');
  const listEl = document.getElementById('pdfPreviewList');

  if (!wrapEl || !countEl || !listEl) return;

  if (!parsedPdfCourses.length) {
    wrapEl.classList.add('hidden');
    listEl.innerHTML = '';
    return;
  }

  wrapEl.classList.remove('hidden');
  countEl.textContent = `${parsedPdfCourses.length} mata kuliah terdeteksi`;

  listEl.innerHTML = parsedPdfCourses.map((c, idx) => `
    <div class="flex items-center justify-between gap-2 p-2 rounded-xl bg-sageCanvas border border-slate-100 tabular-nums">
      <div class="min-w-0">
        <p class="font-bold text-slate-900 truncate">${escapeHtml(c.name)}</p>
        <p class="text-[10px] text-slate-500">Sem. ${Number(c.sem)} • ${c.code ? escapeHtml(c.code) + ' • ' : ''}${Number(c.sks)} SKS • Nilai <strong>${escapeHtml(c.grade)}</strong></p>
      </div>
      <button type="button" onclick="removeParsedPdfItem(${idx})" class="p-1 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0" title="Hapus baris">
        <i data-lucide="x" class="w-3.5 h-3.5"></i>
      </button>
    </div>
  `).join('');

  refreshIcons();
}

function removeParsedPdfItem(index) {
  parsedPdfCourses.splice(index, 1);
  renderPdfPreviewList();
}

async function saveParsedPdfCourses() {
  if (!parsedPdfCourses.length) {
    showToast('Tidak ada data PDF untuk disimpan.');
    return;
  }

  const total = parsedPdfCourses.length;
  for (const c of parsedPdfCourses) {
    await cloudAddCourse(c);
  }

  clearPdfPreview();
  closeKhsModal();
  renderAll();
  showToast(`${total} mata kuliah dari PDF berhasil disimpan ke transkrip!`);
}