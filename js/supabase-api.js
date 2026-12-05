function setSyncIndicator(statusText, isOnline) {
  const sideEl = document.getElementById("syncStatusText");
  const topEl = document.getElementById("topSyncBadge");
  if (sideEl) sideEl.textContent = statusText;
  if (topEl) {
    topEl.textContent = isOnline ? "● Cloud" : "● Lokal";
    topEl.className = `px-2 py-0.5 rounded-full text-[10px] font-bold ${
      isOnline
        ? "bg-emerald-50 text-emerald-700"
        : "bg-slate-100 text-slate-600"
    }`;
  }
}

async function initCloudSync() {
  loadLocalCache();

  if (!supabaseClient) {
    setSyncIndicator("Mode Lokal (Isi config.js)", false);
    return;
  }

  try {
    setSyncIndicator("Menyinkronkan...", true);

    // 1. Cek apakah profil untuk deviceToken ini sudah ada di Supabase
    let { data: student, error } = await supabaseClient
      .from("students")
      .select("*")
      .eq("device_token", state.deviceToken)
      .maybeSingle();

    if (error) throw error;

    // 2. Jika belum ada, buat profil baru saja (tanpa data dummy)
    if (!student) {
      const { data: newStudent, error: insErr } = await supabaseClient
        .from("students")
        .insert({
          device_token: state.deviceToken,
          student_name: state.studentName,
          total_graduation_sks: state.totalGraduationSks,
        })
        .select()
        .single();

      if (insErr) throw insErr;
      student = newStudent;
    }

    state.studentId = student.id;
    state.studentName = student.student_name || "Mahasiswa";
    state.totalGraduationSks = Number(student.total_graduation_sks) || 144;
    state.proSim = student.pro_sim || null;

    // 3. Muat daftar mata kuliah & refleksi asli dari Supabase
    await fetchCloudRecords();
    saveLocalCache();
    setSyncIndicator("Supabase Tersinkron", true);
  } catch (err) {
    console.error("Supabase sync error:", err);
    setSyncIndicator("Offline (Cache Lokal)", false);
  }
}

async function fetchCloudRecords() {
  if (!supabaseClient || !state.studentId) return;

  const [coursesRes, reflRes] = await Promise.all([
    supabaseClient
      .from("courses")
      .select("*")
      .eq("student_id", state.studentId)
      .order("sem", { ascending: true })
      .order("id", { ascending: true }),
    supabaseClient
      .from("reflections")
      .select("*")
      .eq("student_id", state.studentId),
  ]);

  if (!coursesRes.error && Array.isArray(coursesRes.data)) {
    state.courses = coursesRes.data;
  }

  if (!reflRes.error && Array.isArray(reflRes.data)) {
    const mapRefl = {};
    reflRes.data.forEach((r) => {
      mapRefl[r.sem] = r.content;
    });
    state.reflections = mapRefl;
  }
}

async function cloudUpdateStudentProfile(fields) {
  saveLocalCache();
  if (!supabaseClient || !state.studentId) return;
  await supabaseClient
    .from("students")
    .update(fields)
    .eq("id", state.studentId);
}

async function cloudAddCourse(courseObj) {
  if (supabaseClient && state.studentId) {
    const { data, error } = await supabaseClient
      .from("courses")
      .insert({
        student_id: state.studentId,
        sem: courseObj.sem,
        code: courseObj.code,
        name: courseObj.name,
        sks: courseObj.sks,
        grade: courseObj.grade,
      })
      .select()
      .single();

    if (!error && data) {
      state.courses.push(data);
      saveLocalCache();
      return;
    }
  }

  state.courses.push({
    id: Date.now() + Math.floor(Math.random() * 1000),
    ...courseObj,
  });
  saveLocalCache();
}

async function cloudUpdateCourse(id, courseObj) {
  const idx = state.courses.findIndex((c) => Number(c.id) === Number(id));
  if (idx !== -1) {
    state.courses[idx] = { ...state.courses[idx], ...courseObj };
  }
  saveLocalCache();

  if (supabaseClient && state.studentId) {
    await supabaseClient
      .from("courses")
      .update({
        sem: courseObj.sem,
        code: courseObj.code,
        name: courseObj.name,
        sks: courseObj.sks,
        grade: courseObj.grade,
      })
      .eq("id", id);
  }
}

async function cloudDeleteCourse(id) {
  state.courses = state.courses.filter((c) => Number(c.id) !== Number(id));
  saveLocalCache();

  if (supabaseClient && state.studentId) {
    await supabaseClient.from("courses").delete().eq("id", id);
  }
}

async function cloudSaveReflection(sem, content) {
  state.reflections[sem] = content;
  saveLocalCache();

  if (supabaseClient && state.studentId) {
    await supabaseClient
      .from("reflections")
      .upsert(
        { student_id: state.studentId, sem: Number(sem), content },
        { onConflict: "student_id,sem" },
      );
  }
}
