// LucidWRT additions to the OpenWrt Firmware Selector: a setup form that fills in
// the first-boot script (docs/first-boot-install.sh) and adjusts the package list.
// The pure functions are exported for tests (tests/selector.test.mjs).

// Releases at or above `min` ("24.10"); snapshots and release candidates of a
// supported series count as that series.
export function isSupportedVersion(version, min) {
  if (!min) return true;
  const v = String(version).match(/^(\d+)\.(\d+)/);
  const m = String(min).match(/^(\d+)\.(\d+)/);
  if (!v || !m) return false;
  return +v[1] > +m[1] || (+v[1] === +m[1] && +v[2] >= +m[2]);
}

// Single-quote a value for /bin/sh.
export function shellQuote(value) {
  return "'" + String(value).replace(/'/g, "'\\''") + "'";
}

const SCRIPT_VARS = {
  password: "ROOT_PASSWORD",
  hostname: "ROUTER_NAME",
  ssid: "WIFI_SSID",
  key: "WIFI_KEY",
  bands: "WIFI_BANDS",
  country: "WIFI_COUNTRY",
};

// Replace the values of the settings block at the top of the script, keeping
// each line's comment. Throws if the script no longer has one of the variables.
export function fillScript(template, settings) {
  let out = template;
  for (const [field, name] of Object.entries(SCRIPT_VARS)) {
    const re = new RegExp(`^${name}=("[^"\\n]*"|'[^'\\n]*'|\\S*)`, "m");
    if (!re.test(out)) {
      throw new Error(`first-boot script has no ${name}= line`);
    }
    let value = settings[field] ?? "";
    if (Array.isArray(value)) value = value.join(" ");
    out = out.replace(re, () => `${name}=${shellQuote(value)}`);
  }
  return out;
}

// Adjust an ASU package list: LuCI on/off and basic vs full wpad.
// Works in both directions, so it can be re-applied to an edited list.
export function transformPackages(packages, { luci, fullWpad }) {
  let list = packages.filter((p) => p !== "luci" && p !== "-luci");
  list = list.map((p) => {
    const basic = p.match(/^wpad-basic-(mbedtls|openssl|wolfssl)$/);
    const full = p.match(/^wpad-(mbedtls|openssl|wolfssl)$/);
    if (fullWpad && basic) return `wpad-${basic[1]}`;
    if (!fullWpad && full) return `wpad-basic-${full[1]}`;
    return p;
  });
  if (luci) list.push("luci");
  return list;
}

const utf8Length = (s) => new TextEncoder().encode(s).length;

// Returns { errors: [], warnings: [] } for the form settings.
export function checkSettings(s) {
  const errors = [];
  const warnings = [];
  if (!s.password) {
    errors.push("Set an admin password.");
  } else if (/[\r\n]/.test(s.password)) {
    errors.push("The admin password can't contain line breaks.");
  }
  if (
    s.hostname &&
    !/^[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/.test(s.hostname)
  ) {
    errors.push(
      "Router name: letters, digits and hyphens only (no hyphen at the start or end)."
    );
  }
  if (s.key) {
    if (!s.ssid) errors.push("Enter a Wi-Fi name.");
    else if (utf8Length(s.ssid) > 32)
      errors.push("The Wi-Fi name is too long (32 bytes at most).");
    if (s.key.length < 8 || s.key.length > 63)
      errors.push("The Wi-Fi password must have 8 to 63 characters.");
    else if (!/^[\x20-\x7e]+$/.test(s.key))
      errors.push(
        "The Wi-Fi password can only use plain ASCII letters, digits and symbols."
      );
    if (s.bands.length === 0) errors.push("Pick at least one Wi-Fi band.");
  }
  for (const [label, v] of [
    ["Wi-Fi name", s.ssid],
    ["Wi-Fi password", s.key],
  ]) {
    if (/['\\\r\n]/.test(v || "")) {
      errors.push(`The ${label} can't contain ' or \\ characters.`);
    }
  }
  if (s.country && (!/^[A-Z]{2}$/.test(s.country) || s.country === "00")) {
    errors.push("Wi-Fi country: a two-letter code such as ES or US.");
  }
  if (
    s.key &&
    !s.country &&
    s.bands.some((b) => b === "5g" || b === "6g")
  ) {
    warnings.push(
      "Without a Wi-Fi country, the 5 GHz and 6 GHz radios may not start. You can also set it later on the Wi-Fi page."
    );
  }
  return { errors, warnings };
}

// ---- DOM

const $ = (q) => document.querySelector(q);

function readSettings() {
  return {
    password: $("#lucid-password").value,
    hostname: $("#lucid-hostname").value.trim(),
    ssid: $("#lucid-ssid").value,
    key: $("#lucid-key").value,
    bands: [...document.querySelectorAll('input[name="lucid-band"]:checked')].map(
      (e) => e.value
    ),
    country: $("#lucid-country").value.trim().toUpperCase(),
    luci: $("#lucid-luci").checked,
    fullWpad: $("#lucid-wpad").checked,
  };
}

function showMessages({ errors, warnings }, showErrors) {
  const box = $("#lucid-errors");
  box.textContent = "";
  const items = [
    ...(showErrors ? errors.map((m) => ["error", m]) : []),
    ...warnings.map((m) => ["warning", m]),
  ];
  for (const [kind, m] of items) {
    const p = document.createElement("p");
    p.className = `lucid-${kind}`;
    p.textContent = m;
    box.appendChild(p);
  }
  box.classList.toggle("hide", items.length === 0);
}

export async function setupLucidForm(config) {
  const scriptBox = $("#uci-defaults-content");
  const packagesBox = $("#asu-packages");
  let template = "";
  let edited = false;
  let attempted = false;

  try {
    const res = await fetch(config.lucidwrt_script, { cache: "no-cache" });
    if (res.status !== 200) throw new Error(`Failed to fetch ${res.url}`);
    template = await res.text();
  } catch (err) {
    const alert = $("#alert");
    alert.innerText = `Couldn't load the LucidWRT first-boot script: ${err.message}`;
    alert.classList.remove("hide");
  }

  function regenerate() {
    if (edited || !template) return;
    try {
      scriptBox.value = fillScript(template, readSettings());
    } catch (err) {
      scriptBox.value = "";
      showMessages({ errors: [err.message], warnings: [] }, true);
    }
  }

  function applyPackages() {
    const tokens = packagesBox.value.match(/[^\s,]+/g) || [];
    packagesBox.value = transformPackages(tokens, readSettings()).join(" ");
  }

  // A finished build no longer matches the settings: hide its download links.
  function markStale() {
    if (!$("#lucid-downloads").classList.contains("hide")) {
      $("#lucid-downloads").classList.add("hide");
      const pending = $("#lucid-downloads-pending");
      pending.textContent = "Settings changed: build again to download.";
      pending.classList.remove("hide");
      $("#asu-buildstatus").classList.add("hide");
    }
  }

  function onFormChange(e) {
    const s = readSettings();
    $("#lucid-hostname-echo").textContent = s.hostname || "lucidwrt";
    if (e && (e.target.id === "lucid-luci" || e.target.id === "lucid-wpad")) {
      applyPackages();
    }
    regenerate();
    showMessages(checkSettings(s), attempted);
    markStale();
  }

  $("#lucid-form").addEventListener("input", onFormChange);
  $("#lucid-form").addEventListener("submit", (e) => e.preventDefault());
  $("#lucid-password-show").addEventListener("change", (e) => {
    $("#lucid-password").type = e.target.checked ? "text" : "password";
  });
  $("#lucid-country").addEventListener("blur", (e) => {
    e.target.value = e.target.value.trim().toUpperCase();
  });

  scriptBox.addEventListener("input", () => {
    edited = true;
    $("#lucid-script-edited").classList.remove("hide");
    markStale();
  });
  packagesBox.addEventListener("input", markStale);
  $("#lucid-script-reset").addEventListener("click", (e) => {
    e.preventDefault();
    edited = false;
    $("#lucid-script-edited").classList.add("hide");
    regenerate();
  });

  regenerate();

  return {
    applyPackages,
    validate() {
      attempted = true;
      if (!template && !edited) {
        showMessages(
          { errors: ["The first-boot script couldn't be loaded."], warnings: [] },
          true
        );
        return false;
      }
      const result = checkSettings(readSettings());
      showMessages(result, true);
      if (result.errors.length) {
        $("#lucid-errors").scrollIntoView({ block: "center", behavior: "smooth" });
        return false;
      }
      regenerate();
      applyPackages();
      return true;
    },
  };
}

// ---- Downloads of built images, saved as lucidwrt-* instead of openwrt-*

export function lucidFileName(name) {
  return String(name).replace(/^openwrt-/, "lucidwrt-");
}

const toHex = (buf) =>
  [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

// The build server's store sends CORS headers, so the image can be fetched and
// saved under a new name (the download attribute is ignored cross-origin).
// On any failure, fall back to a plain download with the original name.
export function attachRenamedDownload(link, href, name, sha256) {
  const label = link.lastChild;
  const text = label.textContent;
  let busy = false;
  link.addEventListener("click", async (e) => {
    e.preventDefault();
    if (busy) return;
    busy = true;
    try {
      const res = await fetch(href);
      if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
      const total = +res.headers.get("content-length") || 0;
      const reader = res.body.getReader();
      const chunks = [];
      let got = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        got += value.length;
        if (total) label.textContent = `${text} ${Math.floor((got * 100) / total)}%`;
      }
      const blob = new Blob(chunks, { type: "application/octet-stream" });
      if (sha256 && crypto.subtle) {
        const sum = toHex(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()));
        if (sum !== sha256) throw new Error("checksum mismatch");
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = lucidFileName(name);
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      console.warn(`Renamed download failed (${err.message}); downloading ${name}`);
      window.location.href = href;
    } finally {
      label.textContent = text;
      busy = false;
    }
  });
}
