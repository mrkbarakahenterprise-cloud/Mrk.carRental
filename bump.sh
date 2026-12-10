#!/bin/sh
# Kemas kini nombor versi fail CSS/JS supaya pelayar tidak guna cache lama.
# Jalankan sebelum commit: sh bump.sh
V=$(date +%Y%m%d%H%M)
sed -i -E "s#(css/[a-z-]+\.css|js/[a-z-]+\.js)(\?v=[0-9]+)?\"#\1?v=$V\"#g" index.html admin.html fleet.html rujukan.html agent.html sign.html owner.html bayar.html semak.html dokumen.html
echo "Versi aset: $V"
