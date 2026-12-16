# GTD Workspace — Guía de Instalación, Uso y Mantenimiento

Aplicación de gestión personal basada en la metodología **Getting Things Done (GTD)** con tablero Kanban, estadísticas de productividad, comandos de voz con Gemini AI, integración con Google Calendar, extensión de Chrome, servidor MCP y copias de seguridad locales.

---

## 1. Arquitectura del Proyecto

- **Frontend**: React 18 + Vite 5 + Tailwind CSS + Lucide Icons (`src/App.jsx`, `src/components/`).
- **Backend / Base de datos**: Supabase (PostgreSQL, Auth con Google OAuth, Row Level Security y Triggers).
- **Funciones Serverless (Vercel)**: endpoints en `api/` (`/api/gemini-tasks`, `/api/gemini-voice`, `/api/links`, `/api/mcp`).
- **PWA**: `public/manifest.json`, `public/sw.js`, favicons e iconos (`192x192`, `512x512`).
- **Extensiones / Integraciones externas**:
  - `chrome-extension/`: extensión Manifest V3 para guardar enlaces en "Ver más tarde".
  - `mcp-server/`: servidor Model Context Protocol (`gtd-mcp-server.mjs`) para conectar asistentes de IA.

---

## 2. Instalación y Puesta en Marcha

### Requisitos previos
- **Node.js** 18 o superior (recomendado Node 22).
- Una cuenta y proyecto en **Supabase**.
- (Opcional) Cuenta en **Vercel** para desplegar frontend + funciones `/api/*`.
- (Opcional) **API Key de Google AI Studio (Gemini)** para comandos por voz.

### Paso 1: Configurar Supabase
1. En el panel de tu proyecto en Supabase, abre **SQL Editor**.
2. Copia y ejecuta el contenido completo de `supabase/schema.sql`. Esto creará:
   - El tipo enumerado `gtd_status` (`Inbox`, `Next Action`, `Action`, `In Progress`, `Someday`, `Waiting`, `Completado`).
   - Las tablas `contexts`, `projects`, `tasks`, `saved_links` y `user_api_keys`.
   - Los triggers automáticos:
     - `trg_task_completion`: asigna o limpia `completed_at` automáticamente al cambiar el estado a `Completado`.
     - `on_auth_user_created`: crea los contextos iniciales (`Trabajo`, `Casa`) y genera una `api_key` personal al registrarse un usuario.
   - Las políticas **RLS** para aislar los datos por `auth.uid() = user_id`.
3. En **Authentication → Providers**, habilita **Google**:
   - Si vas a usar la integración con Google Calendar, configura las credenciales OAuth de Google Cloud con el scope `https://www.googleapis.com/auth/calendar.events`.

### Paso 2: Variables de entorno
Crea un archivo `.env` en la raíz del proyecto a partir de `.env.example`:

```env
VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
VITE_SUPABASE_ANON_KEY=tu_anon_key_de_supabase
SUPABASE_SERVICE_ROLE_KEY=tu_service_role_key_de_supabase
GEMINI_API_KEY=tu_api_key_de_google_ai_studio
```

> **Importante**: `SUPABASE_SERVICE_ROLE_KEY` y `GEMINI_API_KEY` son claves privadas para los endpoints en `api/` (Vercel); nunca deben llevar el prefijo `VITE_`.

### Paso 3: Instalación y ejecución en local
```bash
npm install
npm run dev
```
Para generar y previsualizar la compilación de producción:
```bash
npm run build
npm run preview
```

### Paso 4: Despliegue en Vercel
1. Conecta el repositorio en Vercel.
2. Añade las 4 variables de entorno anteriores en **Project Settings → Environment Variables**.
3. `vercel.json` ya incluye las reglas de reescritura para que `/api/*` ejecute las funciones serverless y el resto de rutas cargue `index.html`.

### Paso 5: Extensión de Chrome (Opcional)
1. Abre `chrome://extensions/` en Chrome y activa el **Modo de desarrollador**.
2. Pulsa **Cargar descomprimida** y selecciona la carpeta `chrome-extension/`.
3. En la configuración de la extensión, introduce la URL base de tu app (por ejemplo `https://tu-app.vercel.app`) y tu **API Key personal** (disponible dentro de la app en el icono de llave).

---

## 3. Funcionamiento de la Aplicación

### Vistas principales
1. **Inbox**: Bandeja de entrada rápida. Al abrir la app, si hay tareas pendientes en `Inbox`, aparece un aviso emergente para ir directamente a procesarlas o descartarlo.
2. **Tablero Activo (Kanban)**: Organiza tus tareas en `In Progress`, `Next Action`, `Action`, `Waiting` y `Someday`. Permite ampliar cualquier columna, expandir descripciones en Markdown, buscar por texto y filtrar por contexto, proyecto o estado.
3. **Completado**: Historial de tareas finalizadas con fecha de creación y finalización.
4. **Proyectos finalizados**: Gestión de proyectos archivados y posibilidad de reactivarlos.
5. **Ver más tarde**: Lista de enlaces guardados (manualmente o desde la extensión de Chrome), con filtro entre pendientes y leídos.
6. **Estadísticas**: Panel con KPIs (completadas hoy/7 días/mes, racha diaria, tiempo medio de cierre, tasa de finalización), gráfica comparativa *Creadas vs. Completadas* (7d / 30d / 6m), distribución del flujo GTD activo, mapa de calor de 20 semanas y progreso por proyecto/contexto.

### Funciones adicionales en la cabecera
- **Nueva (`+`)**: Crea una tarea nueva asignando estado, contexto y proyecto.
- **Proyectos y Contextos**: Crea, archiva o reactiva proyectos y contextos.
- **API Key (llave)**: Muestra tu clave personal (`gtd_...`) y la URL del endpoint MCP (`/api/mcp?key=...`), además de configurar el modelo de Gemini.
- **Copia de seguridad local (base de datos)**:
  - **Descargar copia (`.json`)**: exporta tus `tasks`, `projects`, `contexts` y `saved_links` en un archivo local `gtd-backup-YYYY-MM-DD.json`.
  - **Restaurar desde archivo**: permite **Combinar / Actualizar** (mantiene datos actuales y añade/actualiza desde la copia) o **Reemplazar todo** (borra tus datos actuales tras doble confirmación y restaura exactamente la copia).
- **Ayuda (`?`)**: Abre esta guía de instalación, funcionamiento y mantenimiento.
- **Botón flotante de Voz (FAB)**: Dicta tareas o comandos en lenguaje natural para crear o consultar elementos mediante Gemini AI.
- **Google Calendar**: Desde cualquier tarea puedes crear un evento en tu calendario y sincronizar cambios de fecha/hora.

---

## 4. Mantenimiento y Buenas Prácticas

### Copias de seguridad periódicas
- Descarga un archivo `.json` desde el botón **Copia de seguridad local** antes de hacer limpiezas masivas o cambios de esquema.
- Guarda esas copias en una carpeta local sincronizada (p. ej. Drive/Dropbox/disco externo) fuera del repositorio Git.

### Mantenimiento de datos GTD
- **Inbox Zero**: Procura procesar regularmente la vista `Inbox` asignando contexto/proyecto o moviendo a `Someday`/`Next Action`.
- **Archivo**: Archiva los proyectos terminados y contextos en desuso desde el modal de **Proyectos y Contextos** para mantener limpios los filtros del tablero.

### Actualización de dependencias y seguridad
- Revisa periódicamente actualizaciones del frontend y del servidor MCP:
  ```bash
  npm outdated
  cd mcp-server && npm outdated
  ```
- Si sospechas que tu `API Key` personal (`gtd_...`) ha quedado expuesta, regenera o actualiza la fila en `user_api_keys` desde Supabase.
- Si cambias `GEMINI_API_KEY` o `SUPABASE_SERVICE_ROLE_KEY`, actualiza las variables en Vercel y vuelve a desplegar.

### Resolución de problemas frecuentes
- **Error al guardar enlaces en `saved_links`**: Verifica que ejecutaste el bloque de `saved_links` de `supabase/schema.sql`. Si la tabla no existe, la app usa automáticamente `localStorage` como respaldo temporal.
- **Google Calendar pide volver a autorizar**: Los *provider tokens* de OAuth caducan periódicamente; pulsa el botón de reautorización de Google Calendar en el modal del evento para renovar el permiso.
- **Cambios en producción no visibles (caché PWA)**: Haz una recarga forzada (`Ctrl+Shift+R` / `Cmd+Shift+R`) o limpia el Service Worker desde *DevTools → Application → Service Workers*.
