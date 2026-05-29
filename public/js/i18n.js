let lang = localStorage.getItem("shushthoai_lang") || "en";
let dict = {};

export async function loadI18n() {
  const res = await fetch(`/i18n/${lang}.json`);
  dict = await res.json();
  document.documentElement.lang = lang === "bn" ? "bn" : "en";
  return { lang };
}

export function getLang() {
  return lang;
}

export async function toggleLang() {
  lang = lang === "en" ? "bn" : "en";
  localStorage.setItem("shushthoai_lang", lang);
  await loadI18n();
  return { lang };
}

export function t(key, fallback = "") {
  return dict[key] || fallback || key;
}

export function formatBDT(n) {
  const val = Number(n || 0);
  return `${val.toLocaleString(lang === "bn" ? "bn-BD" : "en-US")} BDT`;
}

