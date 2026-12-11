function getSavedAccessCode() {
  return localStorage.getItem(STORAGE_KEYS.ACCESS_CODE) || "";
}

function setSavedAccessCode(val) {
  if (!val) {
    localStorage.removeItem(STORAGE_KEYS.ACCESS_CODE);
  } else {
    localStorage.setItem(STORAGE_KEYS.ACCESS_CODE, String(val));
  }
}

function readLocalWorkspace() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.LOCAL_DATA);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (_) {
    return null;
  }
}

function writeLocalWorkspace(payload) {
  localStorage.setItem(STORAGE_KEYS.LOCAL_DATA, JSON.stringify(payload));
}

function ensureDefaultLocalWorkspace(overrideStudent = {}) {
  const existing = readLocalWorkspace();
  const baseStudent = {
    student_name: "",
    email: "",
    phone: "",
    nim_or_note: "",
    target_sks: 144,
    plan_tier: "trial",
    plan_label: "Gratis",
    ...(existing?.student || {}),
    ...overrideStudent,
  };

  const next = {
    student: baseStudent,
    courses: Array.isArray(existing?.courses) ? existing.courses : [],
    reflections:
      existing?.reflections && typeof existing.reflections === "object"
        ? existing.reflections
        : {},
  };

  writeLocalWorkspace(next);
  return next;
}

async function callApi(action, payload = null) {
  const ws = ensureDefaultLocalWorkspace();

  if (action === "register") {
    const name = String(payload?.student_name || "").trim();
    const phone = String(payload?.phone || "").trim();
    const email = String(payload?.email || "").trim();

    const updated = ensureDefaultLocalWorkspace({
      student_name: name,
      phone,
      email,
    });
    setSavedAccessCode("local_user_active");
    return updated;
  }

  if (action === "login") {
    const identifier = String(payload?.identifier || "")
      .trim()
      .toLowerCase();
    const matchesEmail =
      ws.student.email && ws.student.email.toLowerCase() === identifier;
    const matchesPhone =
      ws.student.phone && ws.student.phone.toLowerCase() === identifier;

    if (
      !matchesEmail &&
      !matchesPhone &&
      !ws.student.email &&
      !ws.student.phone
    ) {
      const updated = ensureDefaultLocalWorkspace({
        email: identifier.includes("@") ? identifier : "",
        phone: !identifier.includes("@") ? identifier : "",
      });
      setSavedAccessCode("local_user_active");
      return updated;
    }

    if (!matchesEmail && !matchesPhone) {
      throw new Error(
        "Akun belum ditemukan di perangkat ini. Silakan Daftar dulu.",
      );
    }

    setSavedAccessCode("local_user_active");
    return ws;
  }

  if (action === "google_login") {
    const email = String(payload?.email || "").trim();
    const name = String(payload?.student_name || "").trim();
    const updated = ensureDefaultLocalWorkspace({
      email,
      student_name: name || ws.student.student_name || "",
    });
    setSavedAccessCode("local_user_active");
    return updated;
  }

  if (action === "bootstrap") {
    return ws;
  }

  if (action === "save_course") {
    const idNum = payload?.id ? Number(payload.id) : Date.now();
    const item = {
      id: idNum,
      semester: Math.max(1, Number(payload?.semester || 1)),
      code: String(payload?.code || "")
        .trim()
        .toUpperCase(),
      name: String(payload?.name || "").trim(),
      sks: Math.max(1, Number(payload?.sks || 3)),
      grade: String(payload?.grade || "B")
        .trim()
        .toUpperCase(),
    };

    const idx = ws.courses.findIndex((c) => Number(c.id) === idNum);
    if (idx >= 0) {
      ws.courses[idx] = item;
    } else {
      ws.courses.push(item);
    }
    writeLocalWorkspace(ws);
    return ws;
  }

  if (action === "import_courses") {
    const incoming = Array.isArray(payload?.courses) ? payload.courses : [];
    const baseTime = Date.now();

    incoming.forEach((rawItem, idx) => {
      const name = String(rawItem?.name || "").trim();
      if (!name) return;

      const semester = Math.max(1, Number(rawItem?.semester || 1));
      const code = String(rawItem?.code || "")
        .trim()
        .toUpperCase();
      const sks = Math.max(1, Number(rawItem?.sks || 3));
      const grade = String(rawItem?.grade || "B")
        .trim()
        .toUpperCase();

      const existingIdx = ws.courses.findIndex(
        (c) =>
          Number(c.semester) === semester &&
          String(c.name || "")
            .trim()
            .toLowerCase() === name.toLowerCase(),
      );

      if (existingIdx >= 0) {
        ws.courses[existingIdx] = {
          ...ws.courses[existingIdx],
          semester,
          code: code || ws.courses[existingIdx].code || "",
          name,
          sks,
          grade,
        };
      } else {
        ws.courses.push({
          id: baseTime + idx,
          semester,
          code,
          name,
          sks,
          grade,
        });
      }
    });

    writeLocalWorkspace(ws);
    return ws;
  }

  if (action === "delete_course") {
    const delId = Number(payload?.id);
    ws.courses = ws.courses.filter((c) => Number(c.id) !== delId);
    writeLocalWorkspace(ws);
    return ws;
  }

  if (action === "clear_courses") {
    ws.courses = [];
    writeLocalWorkspace(ws);
    return ws;
  }

  if (action === "apply_retakes") {
    const updates = Array.isArray(payload?.updates) ? payload.updates : [];
    const map = new Map(
      updates.map((u) => [
        Number(u.id),
        String(u.grade || "B")
          .trim()
          .toUpperCase(),
      ]),
    );
    ws.courses = ws.courses.map((c) =>
      map.has(Number(c.id)) ? { ...c, grade: map.get(Number(c.id)) } : c,
    );
    writeLocalWorkspace(ws);
    return ws;
  }

  if (action === "save_reflection") {
    const semKey = String(Number(payload?.semester || 1));
    ws.reflections[semKey] = String(payload?.note || "").trim();
    writeLocalWorkspace(ws);
    return ws;
  }

  if (action === "save_profile") {
    ws.student = {
      ...ws.student,
      student_name: String(payload?.student_name ?? "").trim(),
      email: String(payload?.email ?? "").trim(),
      phone: String(payload?.phone ?? "").trim(),
      nim_or_note: String(payload?.nim_or_note ?? "").trim(),
      target_sks: Math.max(1, Number(payload?.target_sks || 144)),
    };
    writeLocalWorkspace(ws);
    return ws;
  }

  if (action === "set_plan") {
    ws.student = {
      ...ws.student,
      plan_tier: payload?.plan_tier === "pro" ? "pro" : "trial",
      plan_label: payload?.plan_tier === "pro" ? "Pro Aktif" : "Gratis",
    };
    writeLocalWorkspace(ws);
    return ws;
  }

  return ws;
}
