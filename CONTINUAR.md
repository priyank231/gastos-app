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
npm test                      # 63 tests de logica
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
Estado actual: v18 (cuentas de usuario con Firebase Auth, copia individual en la nube, compartido con invitacion por correo, tema claro/oscuro/auto, estilo iOS, OCR de tickets mejorado, importar extracto Trade Republic, copia completa, Excel por periodo). Version estable anterior: tag v13-estable.
Explicacion completa (incluye Firebase): `docs/Explicacion_Proyecto_Gastos.docx`.

## 5b. Firebase (modo compartido)
- Proyecto `gastos-pareja-42b1f`, Firestore en eur3. Config web en `sync.js`.
- Reglas: pega `firestore.rules` en Firebase -> Firestore -> Reglas -> Publicar (hay que volver a publicar si cambian).
- Cada grupo se identifica por su codigo (UUID); es la llave de acceso, no se comparte.

## 5c. Cuentas (v14) - pasos en Firebase
- Authentication -> Metodo de acceso -> activar Correo electronico/Contrasena.
- Firestore -> Reglas -> pegar firestore.rules -> Publicar (incluye users/{uid} y grupos protegidos).
- Volver a v13: git revert v13-estable..HEAD && git push (los grupos protegidos con cuentas dejarian de ir en v13).

## 6. Pendientes
- Probar sincronizacion con dos moviles reales.
- Lector de extractos imagin (hace falta un PDF de muestra SIN IBAN ni nombres).
- Probar en iPhone real: camara, OCR, compartir a WhatsApp, Excel.
- PDF de Trade Republic con texto real (solo se probo uno en imagen).

## Importante
- Tus DATOS viven en el movil, no en git. Para cambiar de movil: Ajustes -> Copia completa.
- Nunca subas al repo extractos PDF, tu Excel ni copias de datos (`*.pdf`, `*.xlsx` estan en `.gitignore`).
