#!/bin/bash
set -eu
cd "$(dirname "$0")"
bash build.sh
mkdir -p .build
tmp=$(mktemp -d "$PWD/.build/check.XXXXXXXX")
cp -R Grove.app "$tmp/"
cp smoke.js "$tmp/Grove.app/Contents/Resources/"
sed -i '' 's|</body>|<script src="smoke.js"></script></body>|' "$tmp/Grove.app/Contents/Resources/index.html"
sed -e 's|root=\[\[\[fm URLsForDirectory.*|root=[NSURL fileURLWithPath:NSProcessInfo.processInfo.environment[@"TESTROOT"]];|' \
    -e '/NSString \*op=body/a\
    if([op isEqual:@"result"]){NSLog(@"%@",body[@"result"]);exit(![body[@"result"] isEqual:@"PASS"]);}' main.m > "$tmp/main.m"
clang -fobjc-arc -framework AVFoundation -framework Cocoa -framework WebKit -framework UniformTypeIdentifiers -lsqlite3 -larchive "$tmp/main.m" -o "$tmp/Grove.app/Contents/MacOS/Grove"
codesign --force --sign - "$tmp/Grove.app"
TESTROOT="$tmp/testdata" "$tmp/Grove.app/Contents/MacOS/Grove"
