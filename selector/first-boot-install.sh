# LucidWRT first-boot script: paste into the firmware selector's "uci-defaults" box
# (or put in /etc/uci-defaults/ of an image). Review the values below first.
# The LucidWRT Firmware Selector (selector/js/lucidwrt.js) fills in the VAR="..." lines below:
# keep one assignment per line with these names.

ROOT_PASSWORD=""            # admin password for SSH and the web UI (empty = none, not recommended)
ROUTER_NAME="lucidwrt"      # router name: http://lucidwrt/ and http://lucidwrt.local/
WIFI_SSID="LucidWRT"        # Wi-Fi network name
WIFI_KEY="lucidwrt"         # Wi-Fi password: WPA needs 8-63 characters (empty = Wi-Fi stays off)
WIFI_BANDS="2g"             # radios to enable: "2g", "5g", "6g" or e.g. "2g 5g"
WIFI_COUNTRY=""             # two-letter code, e.g. "ES"; empty = world domain (most restrictive)

# ---- hostname
[ -n "$ROUTER_NAME" ] && uci set system.@system[0].hostname="$ROUTER_NAME" && uci commit system

# ---- admin password
if [ -n "$ROOT_PASSWORD" ]; then
	printf '%s\n%s\n' "$ROOT_PASSWORD" "$ROOT_PASSWORD" | passwd root >/dev/null 2>&1
fi

# ---- Wi-Fi: one network on the chosen bands; other radios stay off.
# On first boot OpenWrt generates the Wi-Fi config *before* loading the Wi-Fi driver
# (e.g. mt7915e on the GL-MT6000), so the radios may not exist yet. Regenerate it now,
# and if there are still no radios, apply the settings once boot has finished.
if [ ${#WIFI_KEY} -ge 8 ] && [ ${#WIFI_KEY} -le 63 ]; then
	mkdir -p /etc/lucidwrt
	cat > /etc/lucidwrt/firstboot-wifi.sh <<WIFI
#!/bin/sh
# One-shot: apply the first-boot Wi-Fi settings once the radios exist (then delete itself).
n=0
while [ -z "\$(uci -q show wireless | grep '=wifi-device')" ] && [ \$n -lt 24 ]; do
	/sbin/wifi config >/dev/null 2>&1
	[ -n "\$(uci -q show wireless | grep '=wifi-device')" ] && break
	n=\$((n + 1)); sleep 5
done
for radio in \$(uci -q show wireless | sed -n 's/^wireless\.\([^.]*\)=wifi-device\$/\1/p'); do
	case " $WIFI_BANDS " in *" \$(uci -q get wireless.\$radio.band) "*) on=1 ;; *) on=0 ;; esac
	# Empty/00 = leave unset (world domain): hostapd rejects country_code 00.
	case '$WIFI_COUNTRY' in ''|00) uci -q delete wireless.\$radio.country ;; *) uci set wireless.\$radio.country='$WIFI_COUNTRY' ;; esac
	uci set wireless.\$radio.disabled=\$((1 - on))
	for iface in \$(uci -q show wireless | sed -n "s/^wireless\.\([^.]*\)\.device='\$radio'\$/\1/p"); do
		uci set wireless.\$iface.ssid='$WIFI_SSID'
		uci set wireless.\$iface.encryption='sae-mixed'
		uci set wireless.\$iface.key='$WIFI_KEY'
		uci set wireless.\$iface.network='lan'
		uci set wireless.\$iface.disabled=\$((1 - on))
	done
done
uci commit wireless
[ "\$1" = later ] && /sbin/wifi reload
sed -i '/lucidwrt\/firstboot-wifi.sh/d' /etc/rc.local 2>/dev/null
rm -f /etc/lucidwrt/firstboot-wifi.sh
logger -t lucidwrt "first-boot Wi-Fi configured"
WIFI
	chmod 755 /etc/lucidwrt/firstboot-wifi.sh
	/sbin/wifi config >/dev/null 2>&1
	if uci -q show wireless | grep -q '=wifi-device'; then
		/etc/lucidwrt/firstboot-wifi.sh now
	else
		# rc.local runs at the end of boot; run in the background so boot isn't delayed.
		sed -i '/^exit 0/i (/etc/lucidwrt/firstboot-wifi.sh later) </dev/null >/dev/null 2>\&1 \&' /etc/rc.local
	fi
fi

# LucidWRT: install automatically on first boot, as soon as the router has internet.
# (uci-defaults runs before the network is up, so it only drops a hook that waits.)
mkdir -p /etc/lucidwrt
echo "https://raw.githubusercontent.com/ICV2-Software/lucidwrt-packages/main" > /etc/lucidwrt/feed-url
cat > /etc/hotplug.d/iface/95-lucidwrt-reinstall <<'HOOK'
[ "$ACTION" = ifup ] || exit 0
[ -f /usr/share/lucidwrt/release ] && exit 0
url=$(cat /etc/lucidwrt/feed-url 2>/dev/null)
[ -n "$url" ] || exit 0

self=/etc/hotplug.d/iface/95-lucidwrt-reinstall
lock -n /var/lock/lucidwrt-reinstall || exit 0
(
	# Wait (up to 5 min) until the feed is reachable: on a first boot the WAN,
	# DNS and the clock may take a while, and LAN-only ifup events come first.
	n=0
	until uclient-fetch -q -O /dev/null "$url/VERSION" 2>/dev/null; do
		n=$((n + 1)); [ $n -ge 60 ] && break
		sleep 5
	done
	logger -t lucidwrt "LucidWRT not installed; installing from $url"
	# Move ourselves aside: the lucidwrt-feed package installs this same path.
	cp "$self" /tmp/lucidwrt-reinstall.hook && rm -f "$self"
	if uclient-fetch -q -O /tmp/lucidwrt-install.sh "$url/install.sh" && sh /tmp/lucidwrt-install.sh; then
		logger -t lucidwrt "LucidWRT reinstalled"
	else
		logger -t lucidwrt "LucidWRT reinstall failed; will retry on the next interface event"
		[ -f "$self" ] || cp /tmp/lucidwrt-reinstall.hook "$self"
	fi
	rm -f /tmp/lucidwrt-install.sh
	lock -u /var/lock/lucidwrt-reinstall
) </dev/null >/dev/null 2>&1 &
HOOK
chmod 755 /etc/hotplug.d/iface/95-lucidwrt-reinstall
exit 0
