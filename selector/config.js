/* exported config */

// LucidWRT Firmware Selector, based on the OpenWrt Firmware Selector
// (https://github.com/openwrt/firmware-selector-openwrt-org, CC0).
// Device data and stock images come from downloads.openwrt.org; custom images
// are built by the public OpenWrt ASU server with LucidWRT's first-boot script,
// which installs LucidWRT from its package feed once the router is online.
var config = {
  // Show help text for images
  show_help: true,

  // Releases older than this are hidden: LucidWRT runs on OpenWrt 24.10 and later.
  min_version: "24.10",

  // Image download URL
  image_url: "https://downloads.openwrt.org",

  // Info link URL (optional)
  info_url: "https://openwrt.org/start?do=search&id=toh&q={title} @toh",

  // Attended Sysupgrade Server. LuCI is not added by default: LucidWRT replaces it
  // (the setup form can keep it).
  asu_url: "https://sysupgrade.openwrt.org",
  asu_extra_packages: [],

  // LucidWRT first-boot script, filled in from the setup form.
  lucidwrt_script: "first-boot-install.sh",
};
