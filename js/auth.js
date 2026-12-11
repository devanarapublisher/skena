function showAuthToast(message, type = "info") {
  if (typeof showToast === "function") {
    showToast(message, type);
    return;
  }

  const container = document.getElementById("toastContainer");
  if (!container) return;

  const palette =
    type === "error"
      ? "bg-rose-600 text-white"
      : type === "success"
        ? "bg-emeraldDark text-white"
        : "bg-slate-900 text-white";

  const el = document.createElement("div");
  el.className = `px-4 py-3 rounded-2xl text-xs font-bold shadow-lg pointer-events-auto ${palette}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

function switchAuthTab(tab) {
  const isLogin = tab !== "register";
  const loginForm = document.getElementById("loginForm");
  const registerForm = document.getElementById("registerForm");
  const tabLoginBtn = document.getElementById("tabLoginBtn");
  const tabRegisterBtn = document.getElementById("tabRegisterBtn");

  if (loginForm) loginForm.classList.toggle("hidden", !isLogin);
  if (registerForm) registerForm.classList.toggle("hidden", isLogin);

  if (tabLoginBtn) {
    tabLoginBtn.className = isLogin
      ? "py-2 rounded-xl text-xs font-extrabold bg-white text-emeraldDark shadow-sm flex items-center justify-center gap-1.5 cursor-pointer"
      : "py-2 rounded-xl text-xs font-extrabold text-slate-600 flex items-center justify-center gap-1.5 cursor-pointer";
  }

  if (tabRegisterBtn) {
    tabRegisterBtn.className = !isLogin
      ? "py-2 rounded-xl text-xs font-extrabold bg-white text-emeraldDark shadow-sm flex items-center justify-center gap-1.5 cursor-pointer"
      : "py-2 rounded-xl text-xs font-extrabold text-slate-600 flex items-center justify-center gap-1.5 cursor-pointer";
  }

  if (window.lucide && typeof window.lucide.createIcons === "function") {
    window.lucide.createIcons();
  }
}

function completeAuthAndRedirect() {
  setSavedAccessCode("local_user_active");
  window.location.replace("index.html");
}

async function handleLoginSubmit(event) {
  event.preventDefault();
  const input = document.getElementById("loginIdentifier");
  const identifier = (input?.value || "").trim();

  if (!identifier) {
    showAuthToast("Masukkan email atau nomor HP terlebih dahulu.", "error");
    return;
  }

  try {
    await callApi("login", { identifier });
    showAuthToast("Berhasil masuk ke StudiKHS.", "success");
    completeAuthAndRedirect();
  } catch (err) {
    showAuthToast(err.message || "Gagal masuk.", "error");
  }
}

async function handleRegisterSubmit(event) {
  event.preventDefault();
  const student_name = (document.getElementById("regName")?.value || "").trim();
  const phone = (document.getElementById("regPhone")?.value || "").trim();
  const email = (document.getElementById("regEmail")?.value || "").trim();

  if (!student_name) {
    showAuthToast("Nama lengkap wajib diisi.", "error");
    return;
  }
  if (!phone && !email) {
    showAuthToast("Isi minimal nomor HP atau email.", "error");
    return;
  }

  try {
    await callApi("register", { student_name, phone, email });
    showAuthToast("Tersimpan di perangkat ini!", "success");
    completeAuthAndRedirect();
  } catch (err) {
    showAuthToast(err.message || "Gagal menyimpan.", "error");
  }
}

async function handleGoogleLogin() {
  const email = window.prompt("Masukkan alamat email Google kamu:");
  if (!email) return;

  const cleanEmail = email.trim();
  const fallbackName = cleanEmail.split("@")[0] || "";
  const student_name =
    window.prompt("Nama lengkap kamu:", fallbackName) ?? fallbackName;

  try {
    await callApi("google_login", {
      email: cleanEmail,
      student_name: String(student_name).trim(),
    });
    showAuthToast("Masuk dengan Google berhasil!", "success");
    completeAuthAndRedirect();
  } catch (err) {
    showAuthToast(err.message || "Gagal masuk dengan Google.", "error");
  }
}

function logoutAccount() {
  setSavedAccessCode("");
  localStorage.removeItem(STORAGE_KEYS.ACTIVE_PAGE);
  window.location.replace("login.html");
}