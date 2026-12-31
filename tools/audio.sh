#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
for info in 102:daybreak 126:drift 112:pass 133:needles 127:ebb; do
  time=${info%:*}
  tag=${info#*:}
  file=(.cache/raw/music-"$time"s-*.wav)
  ffmpeg -v error -y -i "${file[0]}" -af "loudnorm=I=-18:TP=-2:LRA=11" -ar 44100 -c:a libmp3lame -q:a 3 "public/sound/$tag.mp3"
  ffmpeg -hide_banner -i "public/sound/$tag.mp3" -af 'silencedetect=n=-48dB:d=1.0,volumedetect' -f null - 2>&1 | grep -E 'mean_volume|max_volume|silence_start|Duration'
done
