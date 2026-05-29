const API_BASE = (window.SHUSHTHOAI_CONFIG && window.SHUSHTHOAI_CONFIG.apiBase) || "/api";

export async function apiFetch(path, { method = "GET", headers = {}, body, isForm = false } = {}) {
  const url = `${API_BASE}${path.startsWith("/") ? "" : "/"}${path}`;
  try {
    const opts = {
      method,
      credentials: "include",
      headers: {
        ...(isForm ? {} : { "Content-Type": "application/json" }),
        ...headers
      }
    };
    if (body !== undefined) opts.body = isForm ? body : JSON.stringify(body);

    const res = await fetch(url, opts);
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch (_e) {
      data = { raw: text };
    }
    if (!res.ok) {
      const err = new Error(data?.error || `Request failed (${res.status})`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  } catch (err) {
    if (!navigator.onLine) {
      throw new Error("OFFLINE");
    }
    throw err;
  }
}

