#!/bin/sh
# LucidWRT installer (0.9.35-r1). On the router:
#
#   uclient-fetch -qO- https://raw.githubusercontent.com/ICV2-Software/lucidwrt-packages/main/install.sh | sh
#
# This trusts the LucidWRT signing key, adds the feed for this OpenWrt release and
# installs `lucidwrt`. For a private mirror with Basic auth, pass a token as the
# first argument. Afterwards updates come through the package manager:
#   apk update && apk upgrade                                                      (25.12+)
#   opkg update && opkg upgrade lucidwrt lucidwrt-ui lucidwrt-rpcd lucidwrt-feed   (24.10)
set -e

REPO='https://raw.githubusercontent.com/ICV2-Software/lucidwrt-packages/main'
TOKEN=${1:-${LUCIDWRT_TOKEN:-}}
. /etc/openwrt_release
SERIES=$(echo "$DISTRIB_RELEASE" | cut -d. -f1,2)

die() { echo "lucidwrt: $*" >&2; exit 1; }
AUTH=$REPO
if [ -n "$TOKEN" ]; then
	echo "$TOKEN" | grep -qE '^[A-Za-z0-9_]{20,255}$' || die "that does not look like a valid access token"
	AUTH=$(echo "$REPO" | sed -E "s|^(https?://)|\1lucidwrt:$TOKEN@|")
fi
FEED="$AUTH/openwrt-$SERIES"
fetch() { uclient-fetch -q -O "$2" "$1" 2>/dev/null || wget -q -O "$2" "$1"; }

echo "LucidWRT: OpenWrt $DISTRIB_RELEASE, feed $REPO/openwrt-$SERIES"

save_token() {
	[ -n "$TOKEN" ] || return 0
	mkdir -p /etc/lucidwrt && chmod 700 /etc/lucidwrt
	(umask 077; echo "$TOKEN" > /etc/lucidwrt/repo-token)
}

if command -v apk >/dev/null 2>&1; then
	fetch "$FEED/packages.adb" /tmp/lucidwrt-index || die "no access to LucidWRT packages for OpenWrt $SERIES (offline, or wrong token)"
	rm -f /tmp/lucidwrt-index; save_token
	# Bootstrap key under its own name; lucidwrt-feed installs the permanent one.
	fetch "$AUTH/keys/apk.pub.pem" /etc/apk/keys/lucidwrt-bootstrap.pem || die "cannot download signing key"
	(umask 077; echo "$FEED/packages.adb" > /etc/apk/repositories.d/lucidwrt.list)
	apk update >/dev/null && apk add lucidwrt || { rm -f /etc/apk/keys/lucidwrt-bootstrap.pem; die "install failed"; }
	rm -f /etc/apk/keys/lucidwrt-bootstrap.pem
else
	fetch "$FEED/Packages.gz" /tmp/lucidwrt-index || die "no access to LucidWRT packages for OpenWrt $SERIES (offline, or wrong token)"
	rm -f /tmp/lucidwrt-index; save_token
	fetch "$AUTH/keys/usign.pub" /tmp/lucidwrt.pub || die "cannot download signing key"
	opkg-key add /tmp/lucidwrt.pub >/dev/null && rm -f /tmp/lucidwrt.pub
	(umask 077; echo "src/gz lucidwrt $FEED" > /etc/opkg/lucidwrt.conf)
	opkg update >/dev/null || die "opkg update failed"
	# The key we just added is owned by lucidwrt-feed from now on.
	opkg install --force-overwrite lucidwrt || die "install failed"
fi

/usr/sbin/lucidwrt-feed setup
echo
ip=$(uci -q get network.lan.ipaddr | cut -d/ -f1); echo "LucidWRT installed. Open http://${ip:-<router-address>}/lucidwrt/"
