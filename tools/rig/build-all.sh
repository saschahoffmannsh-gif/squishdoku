#!/bin/sh
# Rebuild every animal GLB (src/models) + its .blend (tools/rig/blend) with headless Blender.
B=${BLENDER:-$HOME/opt/blender-4.2.3-linux-x64/blender}
cd "$(dirname "$0")/../.." || exit 1
for a in animal-1 animal-2 animal-3 animal-4 animal-5; do "$B" -b --python tools/rig/animal-rig.py -- $a >/tmp/rig-$a.log 2>&1 && ! grep -q Traceback /tmp/rig-$a.log && echo "$a ok" || { echo "$a FAILED (see /tmp/rig-$a.log)"; exit 1; }; done
