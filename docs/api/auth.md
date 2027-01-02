# Auth

Rutas bajo `/api/v1/auth`. Los esquemas están en `@swipzen/shared/common`.

## Modos de sesión

El access token dura 15 minutos y va en `Authorization: Bearer <token>`. El refresh token dura 30 días y solo sirve para pedir otro access token. Entre web y móvil cambia cómo viaja el refresh token:

| | Web | Móvil |
|---|---|---|
| Se elige | Por defecto | Con el header `X-Client: mobile` en registro y login |
| El refresh token llega | En la cookie `swipzen_refresh`, que JavaScript no puede leer | En el body, como `refreshToken` |
| Para refrescar o cerrar sesión | Sin body, con `credentials: 'include'` | Con el body `{ "refreshToken": "..." }` |

- Registro, login y refresh responden `AuthResponse`: `{ accessToken, user }`, más `refreshToken` en el modo móvil.
- Refresh no mira `X-Client`: responde por donde llegó el token. Si llegan la cookie y el body, manda el body.
- Al refrescar, el refresh token se cambia por uno nuevo, con otros 30 días. El cliente guarda siempre el que llega.
- Durante los 10 segundos siguientes a un cambio, el nuevo y el anterior dan 200 con ese mismo token nuevo. Es lo que permite recargar dos veces seguidas o abrir varias pestañas (D-024). Iniciar sesión también cuenta como cambio: un refresh inmediato devuelve el mismo token.
- Después de esos 10 segundos, un refresh token que ya se cambió indica que hay dos copias: la API responde 401 y cierra esa sesión, también para quien tenga el vigente. Las demás sesiones de la cuenta siguen abiertas.
- Un uso legítimo también puede caer en ese caso: al cerrar la pestaña mientras carga y volver más tarde, o si una petición con el token anterior llega más de 10 segundos tarde por una red muy lenta. Hay que volver a entrar.
- Iniciar sesión o registrarse cierra la sesión de la cookie que llegue, porque la nueva la reemplaza. El móvil no manda cookie: si en ese momento ya tiene un refresh token guardado, llama antes a logout con él.
- Un 401 no toca la cookie.
- Cerrar sesión, cambiar la contraseña o detectar un token repetido no anula los access tokens ya entregados. Sirven hasta que vencen, así que el cliente tiene que descartarlos.
- Las sesiones y los enlaces vencidos se borran solos: las sesiones, cuando alguien entra o se registra; los enlaces, cuando alguien pide uno.
- La cookie lleva `HttpOnly`, `SameSite=Lax`, `Path=/api/v1/auth`, `Max-Age` de 30 días y, en producción, `Secure`.

## Límite de intentos

Por IP y cada 15 minutos, 10 intentos en cada uno de registro, login, pedir y restablecer contraseña (`AUTH_RATE_LIMIT`). Refresh, logout y me comparten un límite 30 veces mayor. Al pasarse responden 429 `RATE_LIMITED`. Ninguna respuesta dice cuántos intentos quedan: a quien comparte la IP le mostraría cuándo refresca otra persona.

## Endpoints

### POST /auth/register
- Rol: público
- Body: `RegisterInput`
- 201: `AuthResponse`
- Errores: 400 VALIDATION_ERROR · 409 EMAIL_TAKEN · 429 RATE_LIMITED
- Crea solo la cuenta. El perfil nace con el primer `PUT /candidates/me` o `PUT /employers/me` (D-022).
- Ejemplo:

```http
POST /api/v1/auth/register
Content-Type: application/json

{ "email": "ana@example.com", "password": "Clave-segura-1", "role": "CANDIDATE" }
```

```http
HTTP/1.1 201 Created
Set-Cookie: swipzen_refresh=pR0x...; Max-Age=2592000; Path=/api/v1/auth; Expires=...; HttpOnly; SameSite=Lax

{
  "accessToken": "eyJhbGciOi...",
  "user": { "id": "2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69", "email": "ana@example.com", "role": "CANDIDATE" }
}
```

### POST /auth/login
- Rol: público
- Body: `LoginInput`
- 200: `AuthResponse`
- Errores: 400 VALIDATION_ERROR · 401 INVALID_CREDENTIALS · 429 RATE_LIMITED
- El 401 es el mismo si la contraseña no coincide, si la cuenta no existe o si la contraseña cambió mientras se revisaba.
- Ejemplo, en modo móvil:

```http
POST /api/v1/auth/login
Content-Type: application/json
X-Client: mobile

{ "email": "ana@example.com", "password": "Clave-segura-1" }
```

```http
HTTP/1.1 200 OK

{
  "accessToken": "eyJhbGciOi...",
  "refreshToken": "pR0x...",
  "user": { "id": "2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69", "email": "ana@example.com", "role": "CANDIDATE" }
}
```

### POST /auth/refresh
- Rol: público, con un refresh token vigente
- Body: ninguno en la web; `RefreshInput` en móvil
- 200: `AuthResponse`
- Errores: 400 VALIDATION_ERROR (`refreshToken` no es texto) · 401 UNAUTHENTICATED · 429 RATE_LIMITED
- Sin token, vencido o revocado da 401. Uno que se cambió hace más de 10 segundos también, y además cierra la sesión.
- Ejemplo:

```http
POST /api/v1/auth/refresh
Cookie: swipzen_refresh=pR0x...
```

```http
HTTP/1.1 200 OK
Set-Cookie: swipzen_refresh=k7Qm...; Max-Age=2592000; Path=/api/v1/auth; Expires=...; HttpOnly; SameSite=Lax

{
  "accessToken": "eyJhbGciOi...",
  "user": { "id": "2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69", "email": "ana@example.com", "role": "CANDIDATE" }
}
```

### POST /auth/logout
- Rol: público, no exige Bearer
- Body: ninguno en la web; `RefreshInput` en móvil
- 204, haya o no sesión. Cierra la sesión de ese refresh token, aunque ya se haya cambiado, y borra la cookie si llegó. Si llegan la cookie y el body, cierra las dos sesiones
- Errores: 400 VALIDATION_ERROR (`refreshToken` no es texto) · 429 RATE_LIMITED
- Ejemplo:

```http
POST /api/v1/auth/logout
Content-Type: application/json

{ "refreshToken": "pR0x..." }
```

```http
HTTP/1.1 204 No Content
```

### POST /auth/forgot-password
- Rol: público
- Body: `ForgotPasswordInput`
- 204, exista o no la cuenta
- Errores: 400 VALIDATION_ERROR · 429 RATE_LIMITED
- Si la cuenta existe, le llega un correo con el enlace `<primer origen de WEB_ORIGIN>/recuperar?token=<token>`. Dura 1 hora y sirve una vez.
- A cada cuenta le llegan a lo más 3 enlaces cada 15 minutos, sin importar desde qué IP se pidan. Pasado el tope también responde 204, y los enlaces anteriores siguen sirviendo.
- Responde antes de mandar el correo: si el envío falla, queda en el log de la API y aquí no se nota.
- Ejemplo:

```http
POST /api/v1/auth/forgot-password
Content-Type: application/json

{ "email": "ana@example.com" }
```

```http
HTTP/1.1 204 No Content
```

### POST /auth/reset-password
- Rol: público, con el token del correo
- Body: `ResetPasswordInput`
- 204. Cambia la contraseña, anula los demás enlaces y cierra todas las sesiones de la cuenta, también la de un login con la contraseña anterior que venía en camino
- Errores: 400 VALIDATION_ERROR · 400 TOKEN_INVALID (usado, vencido o inexistente) · 429 RATE_LIMITED
- Un VALIDATION_ERROR no gasta el token. Un 204 no abre sesión: después toca iniciar sesión con la contraseña nueva.
- Ejemplo:

```http
POST /api/v1/auth/reset-password
Content-Type: application/json

{ "token": "Zt3v...", "password": "Clave-nueva-2" }
```

```http
HTTP/1.1 204 No Content
```

### GET /auth/me
- Rol: cualquiera con sesión
- 200: `AuthUser`, sin envolver
- Errores: 401 UNAUTHENTICATED · 429 RATE_LIMITED
- Ejemplo:

```http
GET /api/v1/auth/me
Authorization: Bearer eyJhbGciOi...
```

```http
HTTP/1.1 200 OK

{ "id": "2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69", "email": "ana@example.com", "role": "CANDIDATE" }
```
