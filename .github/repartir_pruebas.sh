#!/usr/bin/env bash
# Reparte pruebas/probar_*.cjs en N partes (reparto voraz por peso en segundos de .github/pesos_pruebas.txt, determinista).
# Uso: repartir_pruebas.sh N I          -> pruebas de la parte I (1..N), una por línea
#      repartir_pruebas.sh N            -> "I prueba" de todas las partes
#      repartir_pruebas.sh comprobar N  -> falla si con N partes se pierde o se repite alguna prueba o algún tamaño de pantalla
# probar_dispositivos.cjs va en trozos: «probar_dispositivos.cjs@1/3» se ejecuta con TROZO_TAMANOS=1/3.
# probar_excel_real.cjs se salta: pide un Excel real que no se sube aquí.
set -euo pipefail
LENTA=pruebas/probar_dispositivos.cjs
TROZOS_LENTA=3

pruebas() { ls pruebas/probar_*.cjs | grep -vx 'pruebas/probar_excel_real.cjs'; }

repartir() { # N [I]
  local n=$1 i=${2:-}
  pruebas |
  awk -v lenta="$LENTA" -v t="$TROZOS_LENTA" '$0==lenta { for (i=1;i<=t;i++) print $0 "@" i "/" t; next } { print }' |
  awk -v n="$n" 'NR==FNR { if ($1 !~ /^#/ && NF==2) w[$1]=$2; next }
    { f=$0; sub(/^pruebas\//,"",f); p[++k]=$0; q[k]=(f in w)?w[f]:10 }
    END { # orden por peso desc, luego nombre
      for (i=1;i<=k;i++) for (j=i+1;j<=k;j++) if (q[j]>q[i] || (q[j]==q[i] && p[j]<p[i])) { t=q[i];q[i]=q[j];q[j]=t; t=p[i];p[i]=p[j];p[j]=t }
      for (i=1;i<=k;i++) { m=1; for (x=2;x<=n;x++) if (c[x]<c[m]) m=x; c[m]+=q[i]; print m, p[i] } }' .github/pesos_pruebas.txt - |
  { if [ -n "$i" ]; then awk -v i="$i" '$1==i {print $2}' | sort; else sort -k2; fi; }
}

fallo() { echo "::error::$1" >&2; exit 1; }

tamanos() { # [i/n] -> tamaños de pantalla de ese trozo (sin argumento, todos)
  local r=0 s
  s=$(if [ -n "${1:-}" ]; then export TROZO_TAMANOS=$1; else unset TROZO_TAMANOS; fi; LISTAR_TAMANOS=1 node "$LENTA") || r=$?
  [ "$r" = 3 ] && [ -n "$s" ] || fallo "No se pueden leer los tamaños de $LENTA ($r)"
  echo "$s"
}

comprobar() { # N
  local esperadas items todos hechos="" x t
  esperadas=$(pruebas | sort)
  [ -n "$esperadas" ] || fallo "No hay pruebas"
  items=$(repartir "$1" | awk '{print $2}' | sort)
  [ -z "$(echo "$items" | uniq -d)" ] && [ "$(echo "$items" | sed 's/@.*//' | uniq)" = "$esperadas" ] ||
    { diff <(echo "$esperadas") <(echo "$items" | sed 's/@.*//') >&2 || true; fallo "Hay pruebas sin ejecutar o repetidas en las partes"; }
  if echo "$items" | grep '@' | grep -qv "^$LENTA@"; then fallo "Solo $LENTA puede ir en trozos"; fi
  todos=$(tamanos)
  for x in $(echo "$items" | grep "^$LENTA"); do
    case $x in *@*) t=$(tamanos "${x#*@}") ;; *) t=$todos ;; esac
    hechos+="$t"$'\n'
  done
  [ -z "$(echo "$todos" | sort | uniq -d)" ] && [ "$(printf %s "$hechos" | sort)" = "$(echo "$todos" | sort)" ] ||
    { diff <(echo "$todos" | sort) <(printf %s "$hechos" | sort) >&2 || true; fallo "Hay tamaños de pantalla sin probar o repetidos"; }
  echo "Pruebas repartidas, ninguna repetida ni perdida: $(echo "$esperadas" | wc -l)"
  echo "Tamaños de pantalla, cada uno una sola vez: $(echo "$todos" | tr '\n' ' ')"
  repartir "$1"
}

case ${1:-} in
  comprobar) comprobar "$2" ;;
  *) repartir "$@" ;;
esac
