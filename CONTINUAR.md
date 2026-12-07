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
npm test                      # 132 tests de logica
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
En el iPhone: Perfil -> "Actualizar app" (o cierra y reabre la app).
Si cambias archivos, sube `VERSION` en `sw.js` y `APP_VERSION` en `ui.js`.

## 5. Con Claude Code en el otro PC
Abre la carpeta del repo y dile: "Lee README.md y CONTINUAR.md y sigue el proyecto".
### Estado actual: **v38.3** (07/12/2026) · en validación unos días
| Versión | Qué cambió |
|---|---|
| v38.3 | El punto ya no se queda en ámbar: las escuchas de listas y grupo usan `includeMetadataChanges` para saber cuándo la nube confirma la copia local. |
| v38.2 | Tono de color por modo otra vez: fondo azul en Individual y verde en Compartido; botón + con degradado del modo. |
| v38 | Panel de Gastos «Limpio»: anillo de %, aviso de ritmo, 3 categorías con presupuesto y «Ver todas», botones Ahorro / Objetivos / Grandes gastos. Colores de categoría `--cs1..7` validados para daltonismo. |
| v37.3 | «👥 Compartir»: una lista mía pasa a un grupo con sus productos (`shareList`). |
| v37.2 | Secciones Documentos, Ropa, Calzado, Electrónica, Medicinas; manda la primera palabra; se recalcula por nombre; colores por sección y accesos rápidos. |
| v37.1 | El campo Añadir se vacía bien; «📋 Pegar lista» / «Desde una nota» (`parseBulk`). |
| v37 | Calendario en Listas; listas con `date` y `end`. **Cambió firestore.rules.** |
| v36 / 36.1 | Barra Gastos · Calculadoras · + · Listas · Perfil; listas (`lists.js`, `lists-sync.js`, `lists-ui.js`) sincronizadas en `users/{uid}/lists` y `groups/{gid}/lists`. **Cambió firestore.rules.** |
| v35 y antes | Menú lateral compacto (v35), interés compuesto (v34), calculadora (v33), manual y copia de todo (v32). |

- Volver a v35: rama `claude/v35-estable`. Las reglas actuales siguen sirviendo a v35.
- Ayuda ⓘ por pantalla en `help.js` (incluye Listas y Calculadoras); manual en `manual.js`.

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
