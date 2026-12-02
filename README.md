# Pichanga ⚽

App web para organizar pichangas entre amigos: grupos, partidos 6v6/7v7/8v8/11v11, confirmación con lista de espera,
alineaciones en vivo sobre la cancha, armado de equipos (libre o balanceado) y votación de MVP.

**Stack:** Next.js 15 (App Router) + Firebase (Authentication y Firestore). Se despliega en Netlify.

## Puesta en marcha en Firebase (una sola vez)

1. **Authentication → Sign-in method:** activar **Correo/contraseña** y **Google**.
2. **Authentication → Settings → Authorized domains:** agregar el dominio de Netlify (ej. `pichangas.netlify.app`).
3. **Firestore → Reglas:** pegar el contenido de [`firestore.rules`](firestore.rules) y publicar
   (o `firebase deploy --only firestore:rules`).

La configuración web de Firebase está en [`lib/firebase-config.ts`](lib/firebase-config.ts).

## Desplegar en Netlify

*Add new site → Import from GitHub →* este repo. Netlify detecta Next.js solo (ver `netlify.toml`); no hace falta
configurar variables de entorno.

## Correr en local

Requisitos: Node 22.

```bash
npm install
npm run dev        # http://localhost:3000, usa el proyecto real de Firebase
```

Con emuladores (no toca datos reales; requiere Java y `npm i -g firebase-tools`):

```bash
firebase emulators:start --only auth,firestore
NEXT_PUBLIC_USE_EMULATORS=1 FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npm run dev
```

## Modelo de datos (Firestore)

| Colección | Contenido |
|---|---|
| `users/{uid}` | nombre, email |
| `groupCodes/{CODE}` | grupo al que lleva el código de invitación |
| `groups/{gid}` | nombre, código, `memberIds`, `adminIds` |
| `groups/{gid}/members/{uid}` | nivel 1-5 y posición preferida (para equilibrar equipos) |
| `matches/{mid}` | datos del partido + `players` (confirmaciones, equipo, puesto, pago) + `votes` (MVP) |

Las confirmaciones viven dentro del documento del partido: cada cambio es una transacción y todos ven la cancha
actualizarse en vivo.

## Estructura

- `lib/data.ts` todas las escrituras (grupos, confirmaciones, equipos, MVP)
- `lib/hooks.tsx` lecturas en vivo y sesión
- `lib/teams.ts` algoritmo de equipos balanceados
- `lib/formations.ts` formaciones por formato (2-2-1, 2-3-1, 3-3-1, 4-3-3)
- `app/matches/[id]` página del partido; `opengraph-image.tsx` arma la vista previa para WhatsApp
- `firestore.rules` reglas de seguridad
