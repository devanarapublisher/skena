const API_ENDPOINT = "api.php";

function getSavedAccessCode() {
  return (localStorage.getItem(STORAGE_KEYS.ACCESS_CODE) || "")
    .trim()
    .toUpperCase();
}

function setSavedAccessCode(code) {
  if (code) {
    localStorage.setItem(STORAGE_KEYS.ACCESS_CODE, code.trim().toUpperCase());
  }
}

async function callApi(action, payload = null, overrideCode = null) {
  const code = (overrideCode ?? getSavedAccessCode()).trim().toUpperCase();
  const isPost = payload !== null;

  const params = new URLSearchParams({ action });
  if (code) params.set("code", code);

  const response = await fetch(`${API_ENDPOINT}?${params.toString()}`, {
    method: isPost ? "POST" : "GET",
    headers: isPost ? { "Content-Type": "application/json" } : {},
    body: isPost ? JSON.stringify({ ...payload, code }) : null,
  });

  let data = null;
  try {
    data = await response.json();
  } catch (_) {
    throw new Error("Respons server tidak valid.");
  }

  if (!response.ok || !data.ok) {
    throw new Error(data.error || "Permintaan ke server gagal.");
  }

  if (data.student && data.student.access_code) {
    setSavedAccessCode(data.student.access_code);
  }

  return data;
}
