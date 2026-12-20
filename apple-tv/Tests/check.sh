#!/bin/bash
set -eu
cd "$(dirname "$0")/../.."
tmp=$(mktemp -d)
swiftc -frontend -parse apple-tv/Sources/*.swift
swiftc apple-tv/Sources/Model.swift apple-tv/Sources/Connection.swift apple-tv/Tests/main.swift -o "$tmp/tests"
node apple-tv/Tests/rooms.cjs "$tmp/frames.json"
"$tmp/tests" "$tmp/frames.json"
