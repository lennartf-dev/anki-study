#!/bin/bash
# Compile the upstream decoder only. No package manager or Anki installation needed.
set -eu
mkdir -p .build
version=1.5.7
archive=.build/zstd.tar.gz
if [ ! -f "$archive" ]; then
  curl -fsSL "https://codeload.github.com/facebook/zstd/tar.gz/refs/tags/v$version" -o "$archive.part"
  mv "$archive.part" "$archive"
fi
echo "37d7284556b20954e56e1ca85b80226768902e2edabd3b649e9e72c0c9012ee3  $archive" | LC_ALL=C shasum -a 256 -c -
if [ ! -f .build/zstd.o ] || [ "$archive" -nt .build/zstd.o ] || [ decoder.sh -nt .build/zstd.o ]; then
  tar xzf "$archive" -C .build
  (cd ".build/zstd-$version/build/single_file_libs" && bash create_single_file_decoder.sh >/dev/null 2>&1)
  clang -mmacosx-version-min=14.0 -O2 -c ".build/zstd-$version/build/single_file_libs/zstddeclib.c" -o .build/zstd.o
fi
cp ".build/zstd-$version/LICENSE" Grove.app/Contents/Resources/Zstandard-LICENSE.txt
