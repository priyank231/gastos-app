# Avisos push desde el mini PC (v39)

Avisa en el móvil cuando **otra persona** añade un gasto o un pago en un grupo compartido.
Si el mini PC está apagado, la app funciona igual: solo no llegan avisos (lo añadido mientras tanto no se avisa).

## Una sola vez (desde el PC)
1. **Reglas**: Firebase › Firestore › Reglas › pega `firestore.rules` › Publicar (v39 añade `push_tokens`).
2. **Cuenta de servicio**: Firebase › Configuración del proyecto › Cuentas de servicio › *Generar nueva clave privada*.
   Guárdala como `notifier\cuenta-servicio.json` en el mini PC. **Nunca** en git ni en el chat (el `.gitignore` la excluye).
3. Python 3.10+ en el mini PC (`py --version`).
4. Doble clic en `iniciar.bat` (instala `firebase-admin` y arranca). Debe decir *Esperando nuevos…*.
5. Arranque automático: Programador de tareas › Crear tarea básica › *Al iniciar sesión* › Iniciar programa › `iniciar.bat`.

## En cada móvil
Perfil › **Avisos** › *Activar avisos*. En iPhone la app tiene que estar instalada en la pantalla de inicio.

## Probar
`py gastos_notifier.py --prueba` manda un aviso a todos los móviles dados de alta. El registro queda en `avisos.log`.
Pruebas de la lógica: `py -m unittest test_notifier`.
