#!/bin/sh
# Rebuild the 3D models from the Blender scripts:  sh build.sh [gracie|pen]
cd "$(dirname "$0")"
B="/c/Program Files/Blender Foundation/Blender 5.2/blender.exe"
OUT="$(cygpath -m "$PWD")/game/assets"
one() { "$B" -b --factory-startup --python blender/build_$1.py -- --glb "$OUT/$1.glb" 2>&1 | grep -iE "error|traceback|line [0-9]+, in|^GLB" | sed "s/^/$1: /"; }
if [ -n "$1" ]; then one "$1"; else one gracie & one pen & wait; fi
node game/tools/pack.mjs
