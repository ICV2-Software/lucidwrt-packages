export const $ = document.querySelector.bind(document);
export const $$ = document.querySelectorAll.bind(document);

export function show(query) {
  (typeof query === "string" ? $(query) : query).classList.remove("hide");
}

export function hide(query) {
  (typeof query === "string" ? $(query) : query).classList.add("hide");
}

export function split(str) {
  return str.match(/[^\s,]+/g) || [];
}

export function showAlert(message) {
  $("#alert").innerText = message;
  show("#alert");
}

export function hideAlert() {
  hide("#alert");
  $("#alert").innerText = "";
}

export function setValue(query, value) {
  const e = $(query);
  const p = e.closest(".row");
  if (value !== undefined && value.length > 0) {
    if (e.tagName === "A") {
      e.href = value;
    } else {
      e.innerText = value;
    }
    show(e);
    show(p);
  } else {
    hide(e);
    hide(p);
  }
}

export function formatDate(date) {
  if (date) {
    const d = Date.parse(date);
    return new Date(d).toLocaleString();
  }
  return date;
}

export function append(parent, tag) {
  const element = document.createElement(tag);
  parent.appendChild(element);
  return element;
}

// LucidWRT: fetch JSON from downloads.openwrt.org, retrying failures. "no-store"
// sends a plain GET: the CDN sometimes answers the conditional requests that
// "no-cache" revalidation sends with HTTP 501 (and its 304s carry no CORS headers).
export async function fetchJson(url, attempts = 3) {
  let lastError;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (res.status === 200) {
        return await res.json();
      }
      lastError = new Error(`Failed to fetch ${url} (HTTP ${res.status})`);
    } catch (err) {
      lastError = new Error(`Failed to fetch ${url} (${err.message})`);
    }
    if (i < attempts - 1) {
      await new Promise((r) => setTimeout(r, 500 * (i + 1)));
    }
  }
  throw lastError;
}
