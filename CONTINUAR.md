# Continuar el proyecto desde otro PC

## 1. Requisitos (una vez)
- Git y Node.js 18+ (para `npm test`). Python solo si quieres servir en local.
- Cuenta GitHub `priyank231`. Si pide login, usa el navegador o un token.

## 2. Descargar el proyecto
```
git clone https://github.com/priyank231/gastos-app.git
cd gastos-app
git config user.name "priyank231"
git config user.email "91554199+priyank231@users.noreply.github.com"
```
(El email noreply evita publicar tu Gmail en los commits.)

## 3. Comprobar que todo funciona
```
npm test                      # 111 tests de logica
python -m http.server 8099    # abre http://127.0.0.1:8099
```

## 4. Trabajar y publicar
```
git pull                      # antes de empezar
# ...cambios...
npm test
git add -A && git commit -m "Descripcion"
git push
```
GitHub Pages se actualiza solo en ~1-10 min: https://priyank231.github.io/gastos-app/
En el iPhone: Ajustes -> "Actualizar app" (o cierra y reabre la app).
Si cambias archivos, sube `VERSION` en `sw.js` y `APP_VERSION` en `ui.js`.

## 5. Con Claude Code en el otro PC
Abre la carpeta del repo y dile: "Lee README.md y CONTINUAR.md y sigue el proyecto".
Estado actual: **v38**: panel de Gastos «Limpio» (anillo de %, aviso de ritmo, 3 categorías con presupuesto y «Ver todas», botones Ahorro/Objetivos/Grandes gastos que despliegan su tarjeta); colores de categoría --cs1..7 validados para daltonismo. v37.3: «👥 Compartir» pasa una lista mía a un grupo con sus productos (shareList). v37.2: secciones nuevas (Documentos, Ropa, Calzado, Electrónica, Medicinas), la primera palabra decide la sección y se recalcula por nombre; colores por sección, accesos rápidos y en viajes Documentos y Ropa primero. v37.1: el campo de añadir se vacía bien; «📋 Pegar lista» y «Desde una nota» crean productos desde una nota (parseBulk). v37 (07/12/2026): calendario en Listas (semana arriba, mes desplegable, días con puntos); cada lista puede tener fecha o ida/vuelta (`date`, `end`), con «Hoy», «Faltan N días», «En curso» y «Pasadas». Las reglas añaden `date` y `end`: **volver a publicarlas**. v36.1: ventana Nueva lista con botón a todo el ancho. v36: rediseño. Barra inferior Gastos · Calculadoras · + · Listas · Perfil (Historial dentro de Gastos, Ajustes en Perfil). Inicio con tarjeta del mes, categorías compactas, «Mis listas» y últimos movimientos. Listas (lists.js, lists-sync.js, lists-ui.js): solo listas, sin convertir a gasto; mías en users/{uid}/lists y del grupo en groups/{gid}/lists. **v36 cambia firestore.rules: hay que volver a publicarlas.** Copia de v35: rama `claude/v35-estable`. v35: menú lateral compacto, ya no se corta ninguna opción. v34: calculadora de interés compuesto (interes.js) solo en el menú lateral: gráfico por año, tabla, inflación, subida anual y objetivo. v33: calculadora (calc.js) en el menú lateral y botón junto al +. Antes, v32 (03/12/2026): manual completo dentro de la app (manual.js + manualview.js) y en PDF, copia de seguridad de todo con un boton, hojas que se cierran deslizando, grupos de 2 a 20 personas. Reglas Firestore sin cambios desde v28. Version estable anterior: tag v32-estable.
Si cambia el contenido del manual, editar `manual.js` y regenerar `docs/Manual_*.pdf`.
Explicacion completa (incluye Firebase): `docs/Explicacion_Proyecto_Gastos.docx`.

## 5b. Firebase (modo compartido)
- Proyecto `gastos-pareja-42b1f`, Firestore en eur3. Config web en `sync.js`.
- Reglas: pega `firestore.rules` en Firebase -> Firestore -> Reglas -> Publicar (hay que volver a publicar si cambian).
- Se entra a un grupo con el enlace de invitacion (codigo + clave); quien lo tenga puede entrar.

## 5c. Cuentas (v14) - pasos en Firebase
- Authentication -> Metodo de acceso -> activar Correo electronico/Contrasena.
- Firestore -> Reglas -> pegar firestore.rules -> Publicar (incluye users/{uid} y grupos protegidos). **v27 cambia las reglas: hay que volver a publicarlas**.
- Volver a v13: git revert v13-estable..HEAD && git push (los grupos protegidos con cuentas dejarian de ir en v13).

## 6. Pendientes
- Probar sincronizacion con dos moviles reales.
- Lector de extractos imagin (hace falta un PDF de muestra SIN IBAN ni nombres).
- Probar en iPhone real: camara, OCR, compartir a WhatsApp, Excel.
- PDF de Trade Republic con texto real (solo se probo uno en imagen).

## Importante
- Tus DATOS viven en el movil, no en git. Para cambiar de movil: Ajustes -> Guardar copia de todo.
- Nunca subas al repo extractos PDF, tu Excel ni copias de datos (`*.pdf`, `*.xlsx` estan en `.gitignore`).
