#!/bin/bash
set -eu
cd "$(dirname "$0")"
app=Grove.app/Contents
mkdir -p "$app/MacOS" "$app/Resources"
bash decoder.sh
bash scheduler.sh
clang -I. -I.build/zstd-1.5.7/lib .build/zstd.o -fobjc-arc -Wall -O2 -mmacosx-version-min=14.0 -framework AVFoundation -framework Cocoa -framework WebKit -framework UniformTypeIdentifiers -lsqlite3 -larchive main.m -o "$app/MacOS/Grove"
cp index.html study.js sections.js exams.js daily.js scheduler.js settings.js shortcuts.js style.css landscape.svg "$app/Resources/"
cp Info.plist "$app/"
codesign --force --sign - Grove.app
