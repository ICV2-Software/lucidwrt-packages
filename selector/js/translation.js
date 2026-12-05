import { $$, hideAlert, showAlert } from "./utils.js?v=0.9.35-r1";

let currentLanguage = "";
let currentLanguageJson = {};

function apply(language, languageJson) {
  currentLanguage = language;
  currentLanguageJson = languageJson;
  for (const tr in languageJson) {
    $$(`.${tr}`).forEach((e) => {
      if (e.placeholder !== undefined) {
        e.placeholder = languageJson[tr];
      } else {
        e.innerText = languageJson[tr];
      }
    });
  }
}

export function translate(lang) {
  const newLang = lang || currentLanguage || "en";
  if (currentLanguage === newLang) {
    apply(currentLanguage, currentLanguageJson);
  } else {
    fetch(`langs/${newLang}.json`)
      .then((obj) => {
        if (obj.status !== 200) {
          throw new Error(`Failed to fetch ${obj.url}`);
        }
        hideAlert();
        return obj.json();
      })
      .then((mapping) => apply(newLang, mapping))
      .catch((err) => showAlert(err.message));
  }
}

// LucidWRT: English only; the page's own text is not translated.
export function initTranslation() {
  translate("en");
}
