#!/bin/zsh
# Builds "Tri Fit.app" into ~/Applications, with a copy of the page inside. Run again after any change. Needs Apple's command line tools.
set -e
HERE=${0:A:h}; ROOT=${HERE:h}; NAME="Tri Fit"; OUT="$HOME/Applications/$NAME.app"
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT; A="$TMP/$NAME.app"; R="$A/Contents/Resources"
V=$(sed -n "s/^const V = 'v\([0-9]*\)'.*/\1/p" "$ROOT/sw.js")
mkdir -p "$A/Contents/MacOS" "$R/site/mac" "$R/site/vendor" "$TMP/i.iconset" "$HOME/Applications"
swiftc -O "$HERE/main.swift" -o "$A/Contents/MacOS/TriFit"
cd "$ROOT"
cp *.html *.js *.css *.svg icon-*.png manifest.webmanifest NOTICE.txt "$R/site/"
cp vendor/ort* vendor/rtmdet-ins-tiny-640.onnx vendor/rtmpose-m-halpe26-fp16.onnx "$R/site/vendor/"
cp mac/server.py mac/worker.py "$R/site/mac/"
[[ -f my-fits.json ]] && cp my-fits.json "$R/site/"          # your own earlier fits, only ever on this Mac
P=(tri-fit-profile-*.json(N)); (( $#P == 1 )) && cp "$P[1]" "$R/site/my-profile.json"          # and your profile: opened by itself when the app is still empty
for s in 16 32 128 256 512; do
  sips -z $s $s mac/icon.png --out "$TMP/i.iconset/icon_${s}x${s}.png" >/dev/null
  sips -z $((s*2)) $((s*2)) mac/icon.png --out "$TMP/i.iconset/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$TMP/i.iconset" -o "$R/icon.icns"
cat > "$A/Contents/Info.plist" <<P
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>$NAME</string><key>CFBundleIdentifier</key><string>io.github.smateev77.trifit</string>
<key>CFBundleExecutable</key><string>TriFit</string><key>CFBundleIconFile</key><string>icon</string>
<key>CFBundlePackageType</key><string>APPL</string><key>CFBundleShortVersionString</key><string>$V</string>
<key>NSHighResolutionCapable</key><true/><key>LSMinimumSystemVersion</key><string>13.0</string>
<key>NSCameraUsageDescription</key><string>To film your position on the trainer. The video stays on this Mac.</string>
<key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict></plist>
P
codesign --force --sign - "$A"
if [[ -e "$OUT" ]]; then [[ $(defaults read "$OUT/Contents/Info" CFBundleIdentifier) == io.github.smateev77.trifit ]] || { echo "$OUT is another app; not replaced" >&2; exit 1; }; rm -rf "$OUT"; fi
mv "$A" "$OUT"; echo "Installed: $OUT (version $V)"
