# LucidWRT Firmware Selector

A copy of the [OpenWrt Firmware Selector](https://github.com/openwrt/firmware-selector-openwrt-org) (CC0, upstream
commit `b7e0140`) that builds official OpenWrt images with LucidWRT's first-boot script
([docs/first-boot-install.sh](../docs/first-boot-install.sh)). Device data and stock images come from
downloads.openwrt.org; images are built by the public ASU server (sysupgrade.openwrt.org). On first boot the router
sets its password and Wi-Fi, then installs LucidWRT from the package feed once it is online.

The public ASU server only accepts official package feeds, so LucidWRT can't be built into the image itself; that
needs our own ASU server with the feed on its `repository_allow_list`, or `scripts/build-image.sh`.

## Changes from upstream

- `js/lucidwrt.js`, `lucidwrt.css` (new): the *Set up LucidWRT* form, script and package-list generation, validation.
- `index.html`: branding, the form, the build button outside the *Advanced* section; download links are shown only for
  a finished build (the stock images don't install LucidWRT).
- `config.js`: OpenWrt servers, no LuCI by default, releases from 24.10 (`min_version`).
- `js/images.js` + `attachRenamedDownload`: built images are fetched, checked against their sha256 and saved as
  `lucidwrt-*` (the store sends CORS headers; falls back to a plain download).
- `js/utils.js` `fetchJson`: downloads.openwrt.org JSON is fetched with `cache: "no-store"` and retried; its CDN
  sometimes answers revalidation requests with HTTP 501.
- `js/main.js`, `js/images.js`, `js/models.js`, `js/translation.js`: hooks for the above; English only (`langs/en.json` kept for the
  upstream strings).
- `first-boot-install.sh` is a symlink to `docs/`; `scripts/build-repo.sh` copies the page into the packages repo,
  which serves it with GitHub Pages.

## Run locally

```sh
python3 -m http.server -d .. 8000     # from selector/, then open http://localhost:8000/selector/
node --test ../tests/selector.test.mjs
```
