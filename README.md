# Pichangas PUCP ⚽

App web para organizar pichangas entre amigos: grupos, partidos 6v6/7v7/8v8/11v11, confirmación con lista de espera,
alineaciones en vivo sobre la cancha, armado de equipos (libre o balanceado) y votación de MVP.

**Stack:** Next.js 15 (App Router) + Firebase (Authentication y Firestore). Se despliega en Netlify.

## Puesta en marcha en Firebase (una sola vez)

1. **Authentication → Sign-in method:** activar **Google** (es el único método de inicio de sesión).
2. **Authentication → Settings → Authorized domains:** agregar el dominio de Netlify (ej. `pichangas.netlify.app`).
3. **Firestore → Reglas:** pegar el contenido de [`firestore.rules`](firestore.rules) y publicar.
4. **Storage → Reglas:** pegar el contenido de [`storage.rules`](storage.rules) y publicar (fotos de perfil subidas).

Con la CLI: `firebase deploy --only firestore:rules,storage`.

La configuración web de Firebase está en [`lib/firebase-config.ts`](lib/firebase-config.ts).

## Desplegar en Netlify

*Add new site → Import from GitHub →* este repo. Netlify detecta Next.js solo (ver `netlify.toml`). Solo las notificaciones
necesitan variables de entorno (ver abajo).

## Notificaciones push e instalación como app

1. **Clave VAPID**: Firebase Console → Configuración del proyecto → Cloud Messaging →
   *Certificados push web* → Generar par de claves. Pega la clave pública en `VAPID_KEY`
   de `lib/firebase-config.ts`.
2. **Cuenta de servicio** (para que el servidor envíe los avisos): Configuración del proyecto →
   Cuentas de servicio → *Generar nueva clave privada*. En Netlify → Site configuration →
   Environment variables agrega:
   - `FIREBASE_CLIENT_EMAIL` = `client_email` del JSON
   - `FIREBASE_PRIVATE_KEY` = `private_key` del JSON (con los `\n` tal cual)
3. Vuelve a publicar `firestore.rules` y `storage.rules`.

Avisos que se envían:
- Pichanga creada, cancha pagada, se unió alguien, se bajó alguien, subiste de la lista de espera,
  quedan 1 o 2 cupos, equipos armados por la app, cambio de hora o cancha y pichanga cancelada.
- Recordatorios 24 h / 6 h / 2 h antes (el de 2 h incluye a quién yapear si no has pagado).
- Cuota pendiente: cada 12 h desde que se creó la pichanga, a los inscritos que no pagaron, solo con la cancha ya pagada (hasta 24 h después del partido).
- Después del partido: votar MVP (2 h después de terminar, y otra vez 12 h después a quien no votó),
  y resultado + MVP para todo el grupo (24 h).
- Resumen semanal del grupo, los lunes 9 a. m.

Los recordatorios los corre `netlify/functions/reminders.mts` cada 10 minutos y el resumen
`netlify/functions/weekly.mts`. Con `PUSH_DRY_RUN=1` solo se registran en el log.

En iPhone las notificaciones solo funcionan con la app instalada (Compartir → «Agregar a inicio», iOS 16.4+).
En Android/Chrome aparece el botón «Instalar».

## Correr en local

Requisitos: Node 22.

```bash
npm install
npm run dev        # http://localhost:3000, usa el proyecto real de Firebase
```

Con emuladores (no toca datos reales; requiere Java y `npm i -g firebase-tools`):

```bash
firebase emulators:start --only auth,firestore,storage
NEXT_PUBLIC_USE_EMULATORS=1 FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npm run dev
```

## Modelo de datos (Firestore)

| Colección | Contenido |
|---|---|
| `users/{uid}` | apodo, posiciones (en orden de preferencia), foto (de Google o subida), email |
| `groupCodes/{CODE}` | grupo al que lleva el código de invitación |
| `groups/{gid}` | nombre, código, `memberIds`, `adminIds` |
| `groups/{gid}/members/{uid}` | copia del apodo, foto y posición principal + nivel 1-5 (para equilibrar equipos) |
| `matches/{mid}` | datos del partido + `players` (confirmaciones, equipo, puesto, pago) + `votes` (MVP) |

Las confirmaciones viven dentro del documento del partido: cada cambio es una transacción y todos ven la cancha
actualizarse en vivo.

## Flujo de usuario

1. Entra con Google (si abre el link dentro de WhatsApp, la app le pide abrirlo en Safari o Chrome, porque Google bloquea el login ahí).
2. Primer paso: elige su apodo, sus posiciones y su foto (la de Google, una subida o la inicial del apodo).
3. En **Mi perfil** (su foto arriba a la derecha) puede cambiar todo eso cuando quiera.

## Estructura

- `lib/data.ts` todas las escrituras (grupos, confirmaciones, equipos, MVP)
- `lib/hooks.tsx` lecturas en vivo y sesión
- `lib/teams.ts` algoritmo de equipos balanceados
- `lib/formations.ts` formaciones por formato (2-2-1, 2-3-1, 3-3-1, 4-3-3)
- `app/matches/[id]` página del partido; `opengraph-image.tsx` arma la vista previa para WhatsApp
- `firestore.rules` reglas de seguridad
