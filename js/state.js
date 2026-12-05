const LOCAL_CACHE_KEY = "studikhs_cloud_cache_v1";
const DEVICE_TOKEN_KEY = "studikhs_device_token_v1";

const GRADE_POINTS = {
  "A+": 4.0,
  A: 3.7,
  "B+": 3.3,
  B: 3.0,
  C: 2.0,
  D: 1.0,
  E: 0.0,
};

const RETAKE_TARGET_OPTIONS = ["B", "B+", "A", "A+"];

const QUOTES = [
  "Evaluasi mata kuliah bernilai kecil sejak dini jauh lebih ringan daripada menumpuk perbaikan di akhir masa studi.",
  "Angka IPK adalah cerminan ritme belajar—perbaiki kebiasaan mingguan, maka angkanya akan mengikuti.",
  "Fokus pada mata kuliah berbobot SKS besar yang diulang untuk dampak kenaikan IPK paling terasa.",
];

const DEFAULT_COURSES = [];
const DEFAULT_REFLECTIONS = {};

let state = {
  studentId: null,
  deviceToken: getOrCreateDeviceToken(),
  studentName: "Mahasiswa",
  totalGraduationSks: 144,
  activePage: "home",
  quoteIdx: 0,
  gpaHidden: false,
  selectedSemPoint: null,
  retakeSelections: {},
  proSim: null,
  reflections: {},
  courses: [],
};

function getOrCreateDeviceToken() {
  let token = localStorage.getItem(DEVICE_TOKEN_KEY);
  if (!token) {
    token = "SK-" + Math.random().toString(36).substring(2, 8).toUpperCase();
    localStorage.setItem(DEVICE_TOKEN_KEY, token);
  }
  return token;
}

function saveLocalCache() {
  try {
    localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(state));
  } catch (e) {
    console.warn("Cache lokal penuh:", e);
  }
}

function loadLocalCache() {
  try {
    const raw = localStorage.getItem(LOCAL_CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    state = {
      ...state,
      ...parsed,
      courses: Array.isArray(parsed.courses) ? parsed.courses : [],
      reflections:
        parsed.reflections && typeof parsed.reflections === "object"
          ? parsed.reflections
          : {},
    };
  } catch (e) {
    console.warn("Gagal membaca cache lokal:", e);
  }
}

function ensureRetakeSelections(attentionCourses) {
  attentionCourses.forEach((c, idx) => {
    const key = String(c.id);
    if (!state.retakeSelections[key]) {
      state.retakeSelections[key] = {
        checked: idx === 0,
        targetGrade: "B",
      };
    } else if (
      !RETAKE_TARGET_OPTIONS.includes(state.retakeSelections[key].targetGrade)
    ) {
      state.retakeSelections[key].targetGrade = "B";
    }
  });
}

function computeMetrics(courses = state.courses) {
  const totalSks = courses.reduce((sum, c) => sum + Number(c.sks || 0), 0);
  const totalPoints = courses.reduce(
    (sum, c) => sum + Number(c.sks || 0) * (GRADE_POINTS[c.grade] ?? 0),
    0,
  );
  const ipk = totalSks > 0 ? totalPoints / totalSks : 0;
  const passedSks = courses
    .filter((c) => c.grade !== "E")
    .reduce((sum, c) => sum + Number(c.sks || 0), 0);

  const sems = [...new Set(courses.map((c) => Number(c.sem)))]
    .filter((n) => !Number.isNaN(n))
    .sort((a, b) => a - b);
  let runningSks = 0;
  let runningPts = 0;
  const semSeries = sems.map((sem) => {
    const list = courses.filter((c) => Number(c.sem) === sem);
    const sSks = list.reduce((a, b) => a + Number(b.sks || 0), 0);
    const sPts = list.reduce(
      (a, b) => a + Number(b.sks || 0) * (GRADE_POINTS[b.grade] ?? 0),
      0,
    );
    runningSks += sSks;
    runningPts += sPts;
    return {
      sem,
      ips: sSks > 0 ? sPts / sSks : 0,
      ipk: runningSks > 0 ? runningPts / runningSks : 0,
      sks: sSks,
    };
  });

  const dist = { A: 0, B: 0, C: 0, DE: 0 };
  courses.forEach((c) => {
    const sks = Number(c.sks || 0);
    if (c.grade === "A+" || c.grade === "A") dist.A += sks;
    else if (c.grade === "B+" || c.grade === "B") dist.B += sks;
    else if (c.grade === "C") dist.C += sks;
    else dist.DE += sks;
  });

  const attention = courses
    .filter((c) => ["C", "D", "E"].includes(c.grade))
    .sort((a, b) => Number(b.sks || 0) - Number(a.sks || 0));

  return { totalSks, totalPoints, ipk, passedSks, semSeries, dist, attention };
}

function getPredicate(ipk) {
  if (ipk >= 3.51) return "Cum Laude";
  if (ipk >= 3.01) return "Sangat Memuaskan";
  if (ipk >= 2.76) return "Memuaskan";
  return "Perlu Peningkatan";
}
