#!/usr/bin/env bash
# Reparte pruebas/probar_*.cjs en N trozos (reparto voraz por peso en segundos de .github/pesos_pruebas.txt, determinista).
# Uso: repartir_pruebas.sh N I   -> archivos del trozo I (1..N), uno por línea
#      repartir_pruebas.sh N     -> "I archivo" de todos los trozos
# probar_excel_real.cjs se salta: pide un Excel real que no se sube aquí.
set -euo pipefail
N=$1; I=${2:-}
ls pruebas/probar_*.cjs | grep -vx 'pruebas/probar_excel_real.cjs' |
awk -v n="$N" 'NR==FNR { if ($1 !~ /^#/ && NF==2) w[$1]=$2; next }
  { f=$0; sub(/.*\//,"",f); p[++k]=$0; q[k]=(f in w)?w[f]:10 }
  END { # orden por peso desc, luego nombre
    for (i=1;i<=k;i++) for (j=i+1;j<=k;j++) if (q[j]>q[i] || (q[j]==q[i] && p[j]<p[i])) { t=q[i];q[i]=q[j];q[j]=t; t=p[i];p[i]=p[j];p[j]=t }
    for (i=1;i<=k;i++) { m=1; for (x=2;x<=n;x++) if (c[x]<c[m]) m=x; c[m]+=q[i]; print m, p[i] } }' .github/pesos_pruebas.txt - |
{ if [ -n "$I" ]; then awk -v i="$I" '$1==i {print $2}' | sort; else sort -k2; fi; }
