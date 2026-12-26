#!/usr/bin/env bash
# Reparte pruebas/probar_*.cjs en N partes (reparto voraz por peso en segundos de .github/pesos_pruebas.txt, determinista).
# Uso: repartir_pruebas.sh N I          -> pruebas de la parte I (1..N), una por línea
#      repartir_pruebas.sh N            -> "I prueba" de todas las partes
#      repartir_pruebas.sh comprobar N  -> falla si con N partes se pierde o se repite alguna prueba o algún tamaño de pantalla
#      repartir_pruebas.sh modo         -> «todas» o «datos» (ver modo más abajo)
# Con MODO=datos en el entorno, las pruebas son solo las de LEEN_DATOS.
# probar_dispositivos.cjs va en trozos: «probar_dispositivos.cjs@1/3» se ejecuta con TROZO_TAMANOS=1/3.
# probar_excel_real.cjs se salta: pide un Excel real que no se sube aquí.
set -euo pipefail
LENTA=pruebas/probar_dispositivos.cjs
TROZOS_LENTA=3
# Las que leen lo publicado en datos/ (sin _prueba ni clave.json): es lo único que se pasa cuando un push a main solo cambia eso.
# Si una prueba nueva lee datos/ (con fs, por el servidor local o con git ls-files), va aquí.
LEEN_DATOS="probar_contrasena.cjs probar_extras.cjs probar_licencias.cjs probar_seguridad.cjs probar_sin_personas_reales.cjs probar_web.cjs"

todas_las_pruebas() { ls pruebas/probar_*.cjs | grep -vx 'pruebas/probar_excel_real.cjs'; }
pruebas() { if [ "${MODO:-}" = datos ]; then printf 'pruebas/%s\n' $LEEN_DATOS; else todas_las_pruebas; fi; }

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

comprobar_reparto() { # N
  local esperadas items todos hechos="" x t
  esperadas=$(pruebas | sort)
  [ -n "$esperadas" ] || fallo "No hay pruebas"
  items=$(repartir "$1" | awk '{print $2}' | sort)
  [ -z "$(echo "$items" | uniq -d)" ] && [ "$(echo "$items" | sed 's/@.*//' | uniq)" = "$esperadas" ] ||
    { diff <(echo "$esperadas") <(echo "$items" | sed 's/@.*//') >&2 || true; fallo "Hay pruebas sin ejecutar o repetidas en las partes"; }
  if echo "$items" | grep '@' | grep -qv "^$LENTA@"; then fallo "Solo $LENTA puede ir en trozos"; fi
  echo "Pruebas repartidas, ninguna repetida ni perdida: $(echo "$esperadas" | wc -l)"
  grep -qx "$LENTA" <<<"$esperadas" || return 0
  todos=$(tamanos)
  for x in $(echo "$items" | grep "^$LENTA"); do
    case $x in *@*) t=$(tamanos "${x#*@}") ;; *) t=$todos ;; esac
    hechos+="$t"$'\n'
  done
  [ -z "$(echo "$todos" | sort | uniq -d)" ] && [ "$(printf %s "$hechos" | sort)" = "$(echo "$todos" | sort)" ] ||
    { diff <(echo "$todos" | sort) <(printf %s "$hechos" | sort) >&2 || true; fallo "Hay tamaños de pantalla sin probar o repetidos"; }
  echo "Tamaños de pantalla, cada uno una sola vez: $(echo "$todos" | tr '\n' ' ')"
}

comprobar() { # N: el reparto de todas y el de la lista corta, y se enseña el que toca ahora
  local f
  [ -n "$LEEN_DATOS" ] || fallo "La lista corta está vacía"
  for f in $LEEN_DATOS; do
    [ -f "pruebas/$f" ] && [ "$f" != probar_excel_real.cjs ] || fallo "La lista corta nombra una prueba que no existe: $f"
  done
  echo "Todas:"; MODO=todas comprobar_reparto "$1"
  echo "Lista corta:"; MODO=datos comprobar_reparto "$1"
  echo "Reparto de esta ejecución (${MODO:-todas}):"; repartir "$1"
}

todas() { echo "Todas las pruebas: $1" >&2; echo todas; }

# «datos» solo si es un push normal a main que no cambia nada fuera de datos/ (datos/_prueba y datos/clave.json no cuentan como datos).
# Ante cualquier duda, «todas». Lee EVENTO, REF, ANTES, DESPUES y FORZADO del entorno; los nombres de archivo no se escriben en el registro.
modo() {
  local sha='^[0-9a-f]{40}$' lista f n=0
  [ "${EVENTO:-}" = push ] && [ "${REF:-}" = refs/heads/main ] || { todas "no es un push a main"; return; }
  [ "${FORZADO:-}" = false ] || { todas "push forzado, o no se sabe"; return; }
  [[ ${ANTES:-} =~ $sha && ${DESPUES:-} =~ $sha && ! ${ANTES:-} =~ ^0+$ ]] || { todas "no hay commit anterior"; return; }
  git cat-file -e "$ANTES^{commit}" 2>/dev/null || git fetch -q --no-tags --depth=1 origin "$ANTES" >/dev/null 2>&1 || { todas "no se puede traer el commit anterior"; return; }
  lista=$(mktemp)
  git diff --no-renames --name-only -z "$ANTES" "$DESPUES" -- >"$lista" || { todas "no se puede comparar"; return; }
  while IFS= read -r -d '' f; do   # --no-renames: un renombrado son dos líneas, el nombre viejo y el nuevo
    n=$((n + 1))
    case $f in
      datos/_prueba/* | datos/clave.json) todas "cambia datos/_prueba o datos/clave.json"; return ;;
      datos/*) ;;
      *) todas "cambia algo fuera de datos/"; return ;;
    esac
  done <"$lista"
  [ "$n" -gt 0 ] || { todas "la lista de cambios sale vacía"; return; }
  echo "Solo las pruebas de los datos publicados: $n archivos, todos de datos/" >&2; echo datos
}

case ${1:-} in
  modo) modo ;;
  comprobar) comprobar "$2" ;;
  *) repartir "$@" ;;
esac
