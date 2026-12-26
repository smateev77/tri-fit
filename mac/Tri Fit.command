#!/bin/zsh
# Double-click: starts Tri Fit on this Mac and opens it. Close this window to stop it.
cd "${0:A:h}/.."
U=http://127.0.0.1:8765/
if curl -fs -o /dev/null "$U"; then open "$U"; exit; fi
P="$HOME/Library/Application Support/TriFit/env/bin/python"; [[ -x $P ]] || P=python3
(sleep 1; open "$U") & exec "$P" mac/server.py 8765
