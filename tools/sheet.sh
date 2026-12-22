#!/bin/bash
# tools/sheet.sh <outdir> <size> <seed> name:dist[:shot[:frames]] ...  Renders shots in parallel and tiles them.
out=$1; size=$2; seed=$3; shift 3; mkdir -p "$out"; rm -f "$out"/*.png; pids=(); i=0
while [ $# -gt 0 ]; do node "$(dirname "$0")/shots.mjs" "$out" "$seed" "$size" "${@:1:2}" & pids+=($!); shift $(( $# < 2 ? $# : 2 )); done
wait "${pids[@]}"; montage "$out"/*.png -tile 2x -geometry +4+4 "$out/sheet.jpg"
