#!/bin/zsh
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
node server.mjs &
pid=$!
sleep 1
open http://127.0.0.1:41739/
wait "$pid"
