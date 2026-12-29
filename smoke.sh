#!/bin/bash
set -eu
cd "$(dirname "$0")"
bash build.sh
mkdir -p .build
tmp=$(mktemp -d "$PWD/.build/check.XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
cp -R Grove.app "$tmp/"
testfile=smoke.js
if [ -n "${1:-}" ]; then testfile=import-test.js; fi
cp "$testfile" "$tmp/Grove.app/Contents/Resources/smoke.js"
sed -i '' 's|</body>|<script src="smoke.js"></script></body>|' "$tmp/Grove.app/Contents/Resources/index.html"
sed -e 's|root=\[\[\[fm URLsForDirectory.*|root=[NSURL fileURLWithPath:NSProcessInfo.processInfo.environment[@"TESTROOT"]];|' \
    -e '/NSString \*op=body/a\
    if([op isEqual:@"result"]){NSLog(@"%@",body[@"result"]);exit(![body[@"result"] hasPrefix:@"PASS"]);}\
    if([op isEqual:@"import"]){[self importFile:[NSURL fileURLWithPath:NSProcessInfo.processInfo.environment[@"TESTFILE"]] reply:reply];return;}' main.m > "$tmp/main.m"
grep -q 'root=\[NSURL fileURLWithPath:NSProcessInfo.processInfo.environment' "$tmp/main.m"
clang -I. -I.build/zstd-1.5.7/lib .build/zstd.o -fobjc-arc -framework AVFoundation -framework Cocoa -framework WebKit -framework UniformTypeIdentifiers -lsqlite3 -larchive "$tmp/main.m" -o "$tmp/Grove.app/Contents/MacOS/Grove"
codesign --force --sign - "$tmp/Grove.app"
mkdir -p "$tmp/testdata"
if [ -n "${2:-}" ]; then
  cp "$2" "$tmp/testdata/library.json"
else
  printf '%s' '[{"error":"Previous import failed","history":{}}]' > "$tmp/testdata/library.json"
fi
cp "$tmp/testdata/library.json" "$tmp/before.json"
TESTROOT="$tmp/testdata" TESTFILE="${1:-}" "$tmp/Grove.app/Contents/MacOS/Grove"
cmp "$tmp/before.json" "$tmp/testdata"/library-before-repair-*.json
