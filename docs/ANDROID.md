# App Android

La app es la misma web de `apps/web` dentro de Capacitor. El proyecto nativo está en `apps/web/android/`, y lo que solo corre en la app, en `apps/web/src/native/`.

## Conseguir un APK

**Desde GitHub.** El workflow `Android` compila un APK de prueba y lo deja al final de cada corrida, en Artifacts, con el nombre `swipezen-debug`. Ese APK busca la API en `http://localhost:3000/api/v1`: con `adb reverse tcp:3000 tcp:3000` llega a la de tu computador, desde el emulador o desde un teléfono por USB. Para un teléfono sin cable, abre Actions, Android, Run workflow y escribe la dirección de la API. El botón aparece cuando el workflow está en `main`.

**En tu computador.** Necesitas Node 24, JDK 21 y el SDK de Android, que viene con Android Studio.

```bash
VITE_API_URL=http://localhost:3000/api/v1 npm run android:sync -w @swipzen/web
cd apps/web/android && ./gradlew assembleDebug
```

El APK queda en `apps/web/android/app/build/outputs/apk/debug/app-debug.apk`. Repite los dos comandos después de cada cambio en la web.

## Dirección de la API

Se fija al compilar, con `VITE_API_URL`. Sin la variable, usa la de tu `.env`.

| Dónde corre la app          | `VITE_API_URL`                                 |
| --------------------------- | ---------------------------------------------- |
| Emulador o teléfono por USB | `http://localhost:3000/api/v1` y `adb reverse` |
| Demo o producción           | La dirección `https://` de la API              |

`adb reverse tcp:3000 tcp:3000` hace que el `localhost:3000` del emulador o del teléfono sea el de tu computador. El emulador también llega por [`10.0.2.2`](https://developer.android.com/studio/run/emulator-networking-address), pero el WebView bloquea las imágenes `http://` que vienen de una IP. El APK de prueba acepta `http://` solo hacia `10.0.2.2` y `localhost`. El de publicación solo acepta `https://`.

La API tiene que aceptar el origen de la app. Agrégalo a `WEB_ORIGIN` y deja primero el de la web, que es el que usan los correos:

```bash
WEB_ORIGIN=http://localhost:5173,https://localhost
```

`https://localhost` es la dirección de la app dentro del teléfono, no la de tu computador. Vale igual para la demo y para producción.

## Instalar en un teléfono

El teléfono necesita Android 8 o posterior.

**Por USB.** [Activa las opciones de desarrollador](https://developer.android.com/studio/debug/dev-options) y la depuración por USB. Conecta el teléfono y corre:

```bash
adb install -r apps/web/android/app/build/outputs/apk/debug/app-debug.apk
adb reverse tcp:3000 tcp:3000   # el localhost:3000 del teléfono pasa a ser el de tu computador
```

`adb reverse` se pierde al desconectar el cable.

**Con el archivo.** Pásalo al teléfono y ábrelo. Android pide [permitir la instalación de apps desconocidas](https://developer.android.com/studio/publish#unknown-sources) a la app con que lo abriste. Sirve solo con una API publicada en `https://`.

Si dice que la app no se instaló o que la firma no coincide, desinstala la anterior. Cada corrida de GitHub firma con una clave de prueba distinta.

## Sesión

- El refresh token se guarda con `@aparajita/capacitor-secure-storage`: cifrado con una clave del [Keystore de Android](https://developer.android.com/privacy-and-security/keystore), que no sale del teléfono. No entra en las copias de seguridad.
- La app pide el modo móvil de C-05 y no usa cookies. La web de navegador sigue con su cookie.
- Estar sin red no cierra la sesión, salvo en el límite de más abajo. La cierran salir, entrar con otra cuenta o que la API rechace el token.
- Salir borra el token del teléfono aunque no haya red o la API falle. En ese caso la API no se entera y la sesión queda abierta allá hasta que vence.
- Si la app se abre sin red, muestra el ingreso con un aviso y un botón Reintentar. También prueba sola cada 3 segundos y al volver a la app. Cuando la API responde, la persona entra a su inicio.
  - Los 3 segundos son por D-024: si la API cambió el token y su respuesta se perdió, el anterior sirve 10 segundos más. Un reintento posterior cierra la sesión.
  - Si la API responde con un error suyo (500 o 429), prueba cada 30 segundos, para no gastar el límite de peticiones que comparten los teléfonos con la misma IP (D-023).
  - Límite: si esa respuesta se perdió, la sesión se cierra cuando ningún reintento llega a la API dentro de los 10 segundos. Pasa si la red sigue caída, si la respuesta tarda unos 7 segundos o más en fallar, si la API responde antes con un error suyo, o si la app se cierra o queda en segundo plano.
- Si el almacenamiento seguro no contesta en 5 segundos, la persona entra igual. Si el teléfono no llega a guardar la sesión, al cerrar la app hay que ingresar de nuevo, o vuelve la cuenta anterior si tampoco se pudo borrar.
- El registro de Capacitor está apagado porque escribe en el log del teléfono lo que recibe cada plugin, también el token.

Se eligió ese plugin entre los que se publican en npm:

| Plugin                                         | Capacitor | Cifrado                         | Licencia |
| ---------------------------------------------- | --------- | ------------------------------- | -------- |
| `@aparajita/capacitor-secure-storage` 9.0.0     | 9         | AES-GCM con clave del Keystore  | MIT      |
| `capacitor-secure-storage-plugin` 0.15.0        | 9         | RSA PKCS#1 con clave del Keystore | MIT    |
| `@atroo/capacitor-secure-storage-plugin` 8.0.0  | 8         | No se revisó: no llega a la 9   |          |

## Permisos

La app solo declara el de internet. El CV y las fotos se eligen con el selector del sistema, y la foto la toma la app de cámara del teléfono. Ninguno de los dos necesita un permiso.

Cuando el candidato descarga su CV, se abre el menú de compartir de Android, para guardarlo, abrirlo o enviarlo. Falta lo mismo para la empresa: en la app todavía no puede abrir el CV de un postulante.

La carta y las respuestas de una postulación a medias quedan en el teléfono, para que no se pierdan si Android cierra la app. Se borran al enviarla, al cerrar sesión y al entrar otra cuenta. Si la sesión vence, esperan a que su dueño vuelva a entrar.

Las fotos que deja la cámara y los CV compartidos se borran del teléfono al abrir la app y al cerrar sesión. Un CV compartido hace menos de 10 minutos se queda hasta la próxima vez, porque la app que lo recibió puede estar leyéndolo.

Límite conocido: si al teléfono le falta memoria mientras la cámara está abierta, Android puede cerrar la app y la foto se pierde sin aviso. Hay que tomarla de nuevo o elegirla de la galería. Evitarlo pide el plugin `@capacitor/camera`. Se puede ver con "No conservar actividades", en las opciones de desarrollador.

## Prueba en el emulador

El workflow `Android` instala el APK en un emulador con Android 15, levanta la API con los datos de demostración y corre `apps/web/e2e/android/candidate.android.ts`. El flujo ingresa, decide, sube un CV y una foto, postula, cierra y abre la app, y prueba el botón Atrás y el teclado. No prueba la cámara.

Si falla, el log del trabajo muestra la página, las peticiones, los errores y el logcat de la app, sin contraseñas ni tokens. La captura de pantalla y el logcat completo quedan en Artifacts.

Usa Playwright, que ya está en el repo y se conecta al WebView por adb. Lo que no es parte de la página, como el selector de archivos, se toca con adb. Maestro haría lo mismo, pero suma otra herramienta y otro lenguaje.

Para correrlo en tu computador, con un emulador abierto, Postgres arriba y la API apagada. Usa una base recién sembrada, porque la prueba decide sobre las ofertas de `candidato1`:

```bash
VITE_API_URL=http://localhost:3000/api/v1 npm run android:sync -w @swipzen/web
(cd apps/web/android && ./gradlew assembleDebug)
adb install -r apps/web/android/app/build/outputs/apk/debug/app-debug.apk
adb reverse tcp:3000 tcp:3000
npm run test:android -w @swipzen/web
```

## Qué falta para publicar en Google Play

Revisado el 29 de diciembre de 2026. Las reglas cambian: confirma cada enlace antes de publicar.

**En el proyecto**

- [ ] Confirmar el identificador `cl.swipezen.app`. Después de publicar no se puede cambiar.
- [ ] La API publicada en `https://`, con `https://localhost` en su `WEB_ORIGIN`.
- [ ] Compilar un [Android App Bundle](https://developer.android.com/guide/app-bundle) con `./gradlew bundleRelease`. Google Play no recibe apps nuevas en APK.
- [ ] [Crear la clave de subida y firmar con ella](https://developer.android.com/studio/publish/app-signing). La clave y sus contraseñas van fuera del repo. La clave que firma lo que llega a los teléfonos la guarda Google.
- [ ] Subir [`versionCode`](https://developer.android.com/studio/publish/versioning) en cada entrega. Está en `apps/web/android/app/build.gradle`.
- [ ] Probar la versión de publicación en un teléfono. Pasa por [R8](https://developer.android.com/topic/performance/app-optimization/enable-app-optimization), que quita código y puede romper un plugin. El workflow solo compila la de prueba.
- [ ] Una forma de borrar la cuenta desde la app y desde una página web. [Google Play la exige](https://support.google.com/googleplay/android-developer/answer/13327111) a las apps que permiten crear cuentas. Hoy SwipeZen no la tiene.
- [ ] Una [política de privacidad](https://support.google.com/googleplay/android-developer/answer/10144311), publicada en la web y enlazada dentro de la app. Tampoco existe.

El proyecto ya apunta a la API 37. Google Play pide [la 36 o una posterior](https://developer.android.com/google/play/requirements/target-sdk).

**En la cuenta de Google Play**

- [ ] [Crear la cuenta de desarrollador](https://support.google.com/googleplay/android-developer/answer/6112435). Cuesta 25 dólares, una sola vez, y hay que ser mayor de 18 años.
- [ ] Si la cuenta es personal, hacer una [prueba cerrada](https://support.google.com/googleplay/android-developer/answer/14151465) con 12 personas o más durante 14 días seguidos. Sin eso no se puede publicar.
- [ ] Llenar el formulario de seguridad de los datos. SwipeZen guarda nombre, correo, teléfono, foto, CV y postulaciones.
- [ ] Preparar la ficha de la tienda y una cuenta de prueba para quien revise la app.

**Si reparten el APK sin Google Play.** Android está empezando a exigir que [quien publica una app verifique su identidad](https://developer.android.com/developer-verification). Partió el 30 de septiembre de 2026 en Brasil, Indonesia, Singapur y Tailandia, y llega al resto de los países en 2027.
