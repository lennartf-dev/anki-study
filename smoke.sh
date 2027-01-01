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
if [ "${1:-}" = "--semesters" ]; then testfile=semester-test.js; fi
if [ "${1:-}" = "--exams" ]; then testfile=exam-test.js; fi
if [ "${1:-}" = "--daily" ]; then testfile=daily-test.js; fi
if [ "${1:-}" = "--settings" ]; then
  testfile=settings-test.js
  mkdir -p "$tmp/testdata"
  if [ -n "${3:-}" ]; then cp "$3" "$tmp/testdata/settings.json"; fi
fi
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
elif [ "$testfile" = exam-test.js ] || [ "$testfile" = daily-test.js ]; then
  printf "[]" > "$tmp/testdata/library.json"
else
  printf '%s' '[{"error":"Previous import failed","history":{}}]' > "$tmp/testdata/library.json"
fi
if [ "$testfile" = semester-test.js ]; then
  # Each test owns its media copy so deleting a test deck cannot affect the source.
  for folder in "$(dirname "$2")"/????????-????-????-????-????????????; do
    if [ -d "$folder" ]; then cp -cR "$folder" "$tmp/testdata/"; fi
  done
fi
cp "$tmp/testdata/library.json" "$tmp/before.json"
TESTROOT="$tmp/testdata" TESTFILE="${1:-}" "$tmp/Grove.app/Contents/MacOS/Grove"
if [ "$testfile" = settings-test.js ]; then
  test -s "$tmp/testdata"/Backups/grove-*.json
  TESTROOT="$tmp/testdata" "$tmp/Grove.app/Contents/MacOS/Grove"
elif [ "$testfile" = daily-test.js ]; then
  TESTROOT="$tmp/testdata" "$tmp/Grove.app/Contents/MacOS/Grove"
elif [ "$testfile" = exam-test.js ]; then
  TESTROOT="$tmp/testdata" "$tmp/Grove.app/Contents/MacOS/Grove"
  cmp "$tmp/before.json" "$tmp/testdata/library.json"
elif [ "$testfile" = semester-test.js ]; then
  cmp "$tmp/before.json" "$tmp/testdata"/library-before-split-*.json
else
  cmp "$tmp/before.json" "$tmp/testdata"/library-before-repair-*.json
fi
