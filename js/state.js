const appState = {
  student: {
    access_code: "",
    student_name: "Mahasiswa",
    nim_or_note: "",
    target_sks: 144,
    plan_tier: "trial",
    plan_label: "Gratis / Uji Coba",
    is_active: true,
  },
  courses: [],
  reflections: {},
  activePage: localStorage.getItem(STORAGE_KEYS.ACTIVE_PAGE) || "home",
  hideGpa: localStorage.getItem(STORAGE_KEYS.HIDE_GPA) === "1",
  selectedRetakeIds: new Set(),
  retakeTargetGrades: {},
  selectedChartSem: null,
  quoteIndex: 0,
  isSyncing: false,
};

// Kalibrasi acuan IPS & SKS resmi SIAKAD per semester (aktif bila komposisi matkul semester masih sesuai KHS)
const SIAKAD_SEMESTER_CALIBRATION = {
  1: { sks: 20, ips: 3.35 },
  2: { sks: 19, ips: 2.09 },
  3: { sks: 20, ips: 2.78 },
  4: { sks: 21, ips: 2.57 },
  5: { sks: 17, ips: 3.61 },
  6: { sks: 24, ips: 3.6 },
};

function getGradePoint(grade) {
  return GRADE_POINTS[String(grade || "").toUpperCase()] ?? 0;
}

function isPassingGrade(grade) {
  return String(grade || "").toUpperCase() !== "E";
}

function getPredicate(ipk, totalPassSks) {
  if (totalPassSks === 0) return "Belum Ada Nilai";
  if (ipk >= 3.51) return "Dengan Pujian / Sangat Memuaskan";
  if (ipk >= 3.01) return "Sangat Memuaskan";
  if (ipk >= 2.76) return "Memuaskan";
  if (ipk >= 2.0) return "Cukup / Perlu Evaluasi";
  return "Perhatian Khusus";
}

function buildCourseSignature(semesterCourses) {
  return [...semesterCourses]
    .map(
      (c) =>
        `${String(c.code || "")
          .trim()
          .toUpperCase()}|${String(c.name || "")
          .trim()
          .toLowerCase()}|${Number(c.sks) || 0}|${String(c.grade || "")
          .trim()
          .toUpperCase()}`,
    )
    .sort()
    .join(";");
}

function computeAcademicMetrics(coursesList = appState.courses) {
  let rawTotalPoints = 0;
  let totalSksTaken = 0;
  let totalSksPass = 0;
  const bySemester = {};
  const gradeSksMap = {};

  GRADE_ORDER.forEach((g) => {
    gradeSksMap[g] = 0;
  });

  coursesList.forEach((c) => {
    const sem = Number(c.semester) || 1;
    const sks = Math.max(1, Number(c.sks) || 0);
    const grade = String(c.grade || "B").toUpperCase();
    const pt = getGradePoint(grade);

    rawTotalPoints += pt * sks;
    totalSksTaken += sks;
    if (isPassingGrade(grade)) {
      totalSksPass += sks;
    }

    if (gradeSksMap[grade] !== undefined) {
      gradeSksMap[grade] += sks;
    }

    if (!bySemester[sem]) {
      bySemester[sem] = {
        semester: sem,
        rawPoints: 0,
        sks: 0,
        items: [],
      };
    }
    bySemester[sem].rawPoints += pt * sks;
    bySemester[sem].sks += sks;
    bySemester[sem].items.push(c);
  });

  const semesters = Object.keys(bySemester)
    .map(Number)
    .sort((a, b) => a - b);

  let cumPoints = 0;
  let cumSks = 0;

  const trendSeries = semesters.map((sem) => {
    const item = bySemester[sem];
    const cal = SIAKAD_SEMESTER_CALIBRATION[sem];

    // Gunakan IPS kalibrasi SIAKAD jika jumlah SKS semester cocok dengan KHS acuan
    const useCalibration = Boolean(cal && item.sks === cal.sks);
    const ips =
      item.sks > 0 ? (useCalibration ? cal.ips : item.rawPoints / item.sks) : 0;
    const effectiveSemPoints = ips * item.sks;

    cumPoints += effectiveSemPoints;
    cumSks += item.sks;
    const ipk = cumSks > 0 ? cumPoints / cumSks : 0;

    return {
      semester: sem,
      sks: item.sks,
      ips,
      ipk,
    };
  });

  const totalPoints =
    trendSeries.length > 0
      ? trendSeries.reduce((sum, s) => sum + s.ips * s.sks, 0)
      : rawTotalPoints;

  const ipk = totalSksTaken > 0 ? totalPoints / totalSksTaken : 0;
  const latestSem =
    trendSeries.length > 0 ? trendSeries[trendSeries.length - 1] : null;
  const latestIps = latestSem ? latestSem.ips : 0;
  const latestSemesterNum = latestSem ? latestSem.semester : 1;

  // Prioritas: nilai huruf terendah dulu, lalu SKS terbesar
  const attentionCourses = coursesList
    .filter((c) => LOW_GRADES.includes(String(c.grade || "").toUpperCase()))
    .sort((a, b) => {
      const pDiff = getGradePoint(a.grade) - getGradePoint(b.grade);
      if (pDiff !== 0) return pDiff;
      return (Number(b.sks) || 0) - (Number(a.sks) || 0);
    });

  return {
    ipk,
    latestIps,
    latestSemesterNum,
    totalPoints,
    totalSksTaken,
    totalSksPass,
    trendSeries,
    gradeSksMap,
    attentionCourses,
  };
}
