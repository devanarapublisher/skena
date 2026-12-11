const appState = {
  student: {
    student_name: "",
    email: "",
    phone: "",
    nim_or_note: "",
    target_sks: 144,
    plan_tier: "trial",
    plan_label: "Gratis",
  },
  courses: [],
  reflections: {},
  activeSemester: 1,
  activePage: localStorage.getItem(STORAGE_KEYS.ACTIVE_PAGE) || "home",
  hideGpa: localStorage.getItem(STORAGE_KEYS.HIDE_GPA) === "1",
  retakeDrafts: {},
};

function hasCourseData() {
  return Array.isArray(appState.courses) && appState.courses.length > 0;
}

function formatGpaValue(value, hasData = true) {
  if (appState.hideGpa) return "•••";
  if (
    !hasData ||
    value === null ||
    value === undefined ||
    Number.isNaN(Number(value))
  ) {
    return "-";
  }
  return Number(value).toFixed(2);
}

function calculateGpaFromCourses(list) {
  const arr = Array.isArray(list) ? list : [];
  let totalSks = 0;
  let totalPoints = 0;

  arr.forEach((c) => {
    const sks = Math.max(0, Number(c.sks || 0));
    const grade = String(c.grade || "").toUpperCase();
    const point = grade in GRADE_POINTS ? GRADE_POINTS[grade] : 0;
    totalSks += sks;
    totalPoints += sks * point;
  });

  const hasData = arr.length > 0 && totalSks > 0;
  const gpa = hasData ? totalPoints / totalSks : null;

  return {
    sks: totalSks,
    points: totalPoints,
    gpa,
    hasData,
  };
}

function getCumulativeSummary() {
  return calculateGpaFromCourses(appState.courses);
}

function getSemesterSummary(semester) {
  const semNum = Number(semester || 1);
  const filtered = (appState.courses || []).filter(
    (c) => Number(c.semester || 1) === semNum
  );
  return calculateGpaFromCourses(filtered);
}

function getAvailableSemesters() {
  const set = new Set([1, Number(appState.activeSemester || 1)]);
  (appState.courses || []).forEach((c) => {
    set.add(Math.max(1, Number(c.semester || 1)));
  });
  return Array.from(set).sort((a, b) => a - b);
}

// Perlu Perhatian = khusus nilai C atau E (semua semester), urut dari dampak terbesar + hitung kumulatif berurutan
function getAttentionCourses() {
  const attentionGrades = new Set(["C", "E"]);
  const baseSummary = getCumulativeSummary();
  const basePoints = baseSummary.hasData ? baseSummary.points : 0;
  const totalSks = Math.max(1, baseSummary.sks);
  const targetPoint = GRADE_POINTS["A"] ?? 4.0;

  const rawItems = (appState.courses || [])
    .filter((c) => attentionGrades.has(String(c.grade || "").toUpperCase()))
    .map((c) => {
      const sks = Math.max(0, Number(c.sks || 0));
      const oldGrade = String(c.grade || "").toUpperCase();
      const oldPoint = oldGrade in GRADE_POINTS ? GRADE_POINTS[oldGrade] : 0;
      const pointGain = sks * (targetPoint - oldPoint);

      return {
        ...c,
        grade: oldGrade,
        sks,
        pointGain,
      };
    });

  rawItems.sort((a, b) => {
    if (b.pointGain !== a.pointGain) return b.pointGain - a.pointGain;
    if (Number(a.semester || 1) !== Number(b.semester || 1)) {
      return Number(a.semester || 1) - Number(b.semester || 1);
    }
    return Number(b.sks || 0) - Number(a.sks || 0);
  });

  // Hitung kenaikan IPK secara kumulatif / berurutan dari #1 ke #N
  let runningPoints = basePoints;
  return rawItems.map((item) => {
    const prevGpa = baseSummary.hasData ? runningPoints / totalSks : 0;
    runningPoints += item.pointGain;
    const nextGpa = baseSummary.hasData ? runningPoints / totalSks : 0;
    const deltaGpa = Math.max(0, nextGpa - prevGpa);

    return {
      ...item,
      prevGpa,
      newGpaIfRetaken: nextGpa,
      deltaGpa,
    };
  });
}