# Gestor Rutina 2026 · Monteflor · OTIV — v2.0

Versión mejorada del gestor de mantenimiento. Cambios principales respecto a la
versión anterior:

- **Almacenamiento en la nube (Firebase Firestore)** en vez de `localStorage`
  / IndexedDB del navegador. Los datos ahora se sincronizan en tiempo real
  entre todos los dispositivos y usuarios conectados.
- **Sistema de permisos por rol** (Administrador, Supervisor, Técnico) con
  inicio de sesión, registro con aprobación y reglas de seguridad en el
  servidor (`firestore.rules`) — no solo ocultar botones en pantalla.
- **Evidencias fotográficas guardadas en la base de datos** (colección
  `fotos` de Firestore), no en Google Drive ni en ningún servicio externo.
- **Archivos separados**: `styles.css` (estilos), `config.json` (catálogo:
  etapas, estados, colores, roles), `app.js` (lógica), `firebase-config.js`
  (credenciales propias del proyecto).
- Corrección de errores de plantilla en la generación de informes/PDF que
  mostraban texto roto (`\(`, `\)`) en vez de los datos reales.
- Funciones nuevas: indicador de conexión/sincronización en vivo, eliminar
  solicitudes (solo admin), panel de gestión de usuarios, respaldo automático
  en la nube además de la descarga local, auditoría con el correo de quién
  hizo cada acción, límite configurable de fotos por solicitud.
- Se conservan todas las funciones originales: gestor con filtros, tablero de
  estadísticas y gráficos, generación de OT y aviso por WhatsApp, informes en
  PDF y Excel, auditoría, backup/restauración y modo oscuro/claro.

## Archivos del proyecto

```
index.html            estructura de la aplicación
styles.css             estilos
config.json             catálogo/configuración editable sin tocar código
app.js                   lógica de la aplicación (Firebase, permisos, UI)
firebase-config.js       credenciales de tu proyecto Firebase (debes completarlo)
firestore.rules          reglas de seguridad / permisos para copiar en Firebase
```

## Paso 1 — Crear el proyecto en Firebase (gratis)

1. Entra a https://console.firebase.google.com y crea un proyecto nuevo.
2. En **Compilación > Authentication > Sign-in method**, activa el proveedor
   **Correo electrónico/contraseña**.
3. En **Compilación > Firestore Database**, crea la base de datos en modo
   producción (elige la región más cercana).
4. En **Reglas** de Firestore, reemplaza el contenido por el de
   `firestore.rules` de este proyecto y publica.
5. En **Configuración del proyecto > General > Tus apps**, agrega una app
   Web y copia el objeto de configuración.
6. Pega esos valores en `firebase-config.js`.

## Paso 2 — Crear el primer administrador

Como el primer usuario que se registra queda como `tecnico` y sin aprobar
(por seguridad), debes convertirlo en administrador manualmente la primera
vez:

1. Regístrate desde la app con tu correo (pestaña "Crear cuenta").
2. En la consola de Firebase, ve a **Firestore Database > usuarios**, abre tu
   documento (el id es tu UID) y cambia manualmente:
   - `rol`: `admin`
   - `aprobado`: `true`
3. Vuelve a la app — quedarás dentro automáticamente con permisos completos.
   Desde ahí podrás aprobar y asignar roles a los demás usuarios desde la
   pestaña **Usuarios**.

## Paso 3 — Publicar el sitio

Cualquier hosting de archivos estáticos funciona (Firebase Hosting, Netlify,
GitHub Pages, un servidor propio). Solo asegúrate de subir los 5 archivos
juntos en la misma carpeta. Con Firebase Hosting (recomendado, ya usas el
mismo proyecto):

```bash
npm install -g firebase-tools
firebase login
firebase init hosting   # selecciona esta carpeta como "public"
firebase deploy
```

> Importante: la app debe abrirse desde un servidor (http/https), no como
> archivo local `file://`, porque `config.json` se carga con `fetch`.

## Roles y permisos

| Acción                          | Admin | Supervisor | Técnico |
|----------------------------------|:---:|:---:|:---:|
| Ver solicitudes                  | ✅ | ✅ | ✅ |
| Crear / editar solicitudes        | ✅ | ✅ | — |
| Agregar fotos / finalizar OT      | ✅ | ✅ | ✅ |
| Generar OT / notificar WhatsApp   | ✅ | ✅ | — |
| Eliminar solicitudes              | ✅ | — | — |
| Exportar PDF / Excel              | ✅ | ✅ | — |
| Ver / exportar auditoría          | ✅ | ✅ | — |
| Backup / restaurar                | ✅ | — | — |
| Gestionar usuarios y roles        | ✅ | — | — |

Los permisos están definidos en dos lugares que deben coincidir:
`config.json` (para mostrar/ocultar botones) y `firestore.rules` (para
bloquear el acceso real en el servidor, aunque alguien manipule el navegador).

## Notas sobre las fotos

Cada foto se comprime a un ancho máximo de 900px y calidad JPEG 0.78 antes de
guardarse como documento en la colección `fotos` de Firestore (no se sube a
Drive ni a ningún almacenamiento de archivos). Firestore permite hasta 1 MB
por documento, así que una foto comprimida normalmente ocupa muy por debajo
de ese límite.
