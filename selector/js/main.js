import { $, fetchJson, hideAlert, show, showAlert } from "./utils.js?v=0.9.35-r1";
import { initTranslation } from "./translation.js?v=0.9.35-r1";
import { createAsuRequestBuilder } from "./asu.js?v=0.9.35-r1";
import { updateImages } from "./images.js?v=0.9.35-r1";
import { isSupportedVersion, setupLucidForm } from "./lucidwrt.js?v=0.9.35-r1";
import {
  insertSnapshotVersions,
  normalizeOverviewProfiles,
  setModel,
  setupProfilesAutocomplete,
  setupSelectList,
} from "./models.js?v=0.9.35-r1";

let currentDevice = {};
let urlParams;
let customDevicePackages = {};
// Upstream commit this page is based on; sent to ASU as the client name.
const ofsVersion = "b7e0140-lucidwrt";
const progress = {
  "tr-init": 5,
  "tr-queued": 10,
  "tr-started": 12,
  "tr-container-setup": 15,
  "tr-download-imagebuilder": 20,
  "tr-validate-revision": 25,
  "tr-validate-manifest": 30,
  "tr-unpack-imagebuilder": 40,
  "tr-calculate-packages-hash": 60,
  "tr-building-image": 80,
};

const config = window.config;

function setCurrentDevice(next) {
  currentDevice = next;
}

let lucid = null;

function updateImagesBound(version, mobj) {
  return updateImages(version, mobj, {
    config,
    currentDevice,
    customDevicePackages,
    onPackagesReset: () => lucid && lucid.applyPackages(),
  });
}

const buildAsuRequest = createAsuRequestBuilder({
  config,
  progress,
  ofsVersion,
  getCurrentDevice: () => currentDevice,
  updateImages: updateImagesBound,
});

async function init() {
  urlParams = new URLSearchParams(window.location.search);
  $("#ofs-version").innerText = ofsVersion;

  if (typeof config.asu_url !== "undefined") {
    show("#asu");
  }

  customDevicePackages = await fetch("device_packages.json", {
    cache: "no-cache",
  })
    .then((obj) => (obj.status === 200 ? obj.json() : {}))
    .catch(() => ({}));

  const upstreamConfig = await fetchJson(config.image_url + "/.versions.json")
    .then((obj) => {
      const versions = obj.versions_list.filter((version) =>
        isSupportedVersion(version, config.min_version)
      );

      if (config.upcoming_version) {
        versions.push(obj.upcoming_version);
      }

      if (config.show_snapshots) {
        insertSnapshotVersions(versions);
      }

      return {
        versions: versions,
        image_url_override: obj.image_url_override,
        default_version: obj.stable_version,
      };
    })
    .catch((err) => showAlert(err.message));

  if (!upstreamConfig) {
    return;
  }

  if (!config.versions) {
    config.versions = upstreamConfig.versions;
  }
  if (!config.default_version) {
    config.default_version = upstreamConfig.default_version;
  }
  config.overview_urls = {};
  config.image_urls = {};

  const overviewUrl = config.image_url;
  const imageUrl = upstreamConfig.image_url_override || config.image_url;
  for (const version of config.versions) {
    if (version === "SNAPSHOT") {
      config.overview_urls[version] = `${overviewUrl}/snapshots/`;
      config.image_urls[version] = `${imageUrl}/snapshots/`;
    } else {
      config.overview_urls[version] = `${overviewUrl}/releases/${version}`;
      config.image_urls[version] = `${imageUrl}/releases/${version}`;
    }
  }

  setupSelectList(
    $("#versions"),
    config.versions,
    (version) => {
      const currentOverviewUrl = `${config.overview_urls[version]}/.overview.json`;
      fetchJson(currentOverviewUrl)
        .then((obj) => {
          hideAlert();
          return normalizeOverviewProfiles(obj);
        })
        .then((obj) => {
          setupProfilesAutocomplete(version, obj, {
            updateImages: updateImagesBound,
            changeModelContext: {
              config,
              updateImages: updateImagesBound,
              setCurrentDevice,
            },
          });

          setModel(
            obj,
            currentDevice.target || urlParams.get("target"),
            currentDevice.id || urlParams.get("id")
          );
          $("#models").onkeyup();
        })
        .catch((err) => showAlert(err.message));
    },
    urlParams,
    config
  );

  lucid = await setupLucidForm(config);
  updateImagesBound();
  initTranslation();

  const asuButton = $("#asu-request-build");
  if (asuButton) {
    asuButton.addEventListener("click", (e) => {
      e.preventDefault();
      if (lucid.validate()) {
        buildAsuRequest();
      }
    });
  }
}

document.addEventListener("DOMContentLoaded", init);
