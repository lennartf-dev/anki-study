#!/bin/bash
set -eu
# MIT-licensed browser build. No network calls at runtime.
archive=.build/ts5.tgz
if [ ! -f "$archive" ]; then
  curl -fsSL https://registry.npmjs.org/ts-fsrs/-/ts-fsrs-5.2.3.tgz -o "$archive.part"
  mv "$archive.part" "$archive"
fi
digest=$(openssl dgst -sha512 -binary "$archive" | openssl base64 -A)
test "$digest" = 'R3IjceC9WfnvUin6Nx+DwqEzh3Qil6Gg2yEHqvocUcC7Nbi+xDrFg/1fKaYBT0tJedDnDAguXMSX0hijhi859w==' || { echo "ts-fsrs integrity check failed"; exit 1; }
res=Grove.app/Contents/Resources
LC_ALL=C tar xOf "$archive" package/dist/index.umd.js > "$res/fsrs.js"
LC_ALL=C tar xOf "$archive" package/LICENSE > "$res/FSRS-LICENSE.txt"
