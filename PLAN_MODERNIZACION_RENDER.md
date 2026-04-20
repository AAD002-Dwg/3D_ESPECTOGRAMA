# Plan de Modernización y Despliegue en Render: Espectrograma 3D

> **Versión:** 2.0 — Revisado tras auditoría completa del código fuente  
> **Fecha:** 19 de Abril de 2026  
> **Repositorio:** [AAD002-Dwg/3D_ESPECTOGRAMA](https://github.com/AAD002-Dwg/3D_ESPECTOGRAMA)

---

## 1. Objetivos del Proyecto

| Objetivo | Descripción |
| :--- | :--- |
| **Modernización** | Reemplazar el toolchain legacy (Gulp 3, Browserify, Jade, jQuery) por **Vite + ES Modules** |
| **Cero Pérdida de Datos** | Migrar **todos** los assets, módulos JS, shaders, fuentes, y archivos de audio al nuevo proyecto |
| **Rendimiento** | HMR instantáneo en desarrollo; bundle optimizado con tree-shaking y code-splitting en producción |
| **Estética Premium** | Rediseño visual con efectos glow, glassmorphism y micro-animaciones |
| **Despliegue** | Deploy automático en **Render** (Static Site) desde la rama `main` de GitHub |

---

## 2. Inventario Completo del Código Actual

> [!IMPORTANT]
> Antes de migrar, es esencial saber **exactamente** qué archivos existen y qué función cumplen.  
> Así garantizamos que no se pierda nada en la migración.

### 2.1 Módulos JavaScript (Lógica de la App)

| Archivo | Función | Dependencias | Complejidad |
| :--- | :--- | :--- | :--- |
| `main.js` | Entry point, orquesta UI y audio playback | jQuery, `spectrogram.js` | Media |
| `UI/spectrogram.js` (792 líneas) | **Núcleo**: controles de UI, upload, panel de settings, waveform timeline, FFT offline, presets | jQuery, `Player`, `ThreeVisualizer`, `Util` | **Alta** |
| `UI/player.js` (219 líneas) | Web Audio API: reproducción, micrófono, buffer, bandpass filter, tone generator | `Util` | Media |
| `3D/three_visualizer.js` (445 líneas) | **Motor 3D**: BufferGeometry, starfield, temas con LUTs, cámara libre/follow/orto, export OBJ/PNG, geometrías (cylinder, spiral, mirrored) | `THREE` (global) | **Alta** |
| `3D/visualizer.js` (470 líneas) | Visualizador WebGL legacy con shaders custom (NO se usa actualmente — `spectrogram.js` importa `three_visualizer.js`) | `Matrix4x4`, `CameraController`, `o3djs` | Alta (pero **inactivo**) |
| `3D/cameracontroller.js` | Controlador de cámara del visualizador legacy | — | Baja |
| `3D/matrix4x4.js` | Matemáticas de matrices 4×4 para WebGL manual | — | Media |
| `util/util.js` | Carga de audio (`loadTrackSrc`), escala logarítmica (`lin2log`, `log2lin`) | — | Baja |
| `o3djs/*.js` (4 archivos) | Librería o3d de Google para shaders — usada solo por `visualizer.js` (legacy) | — | Alta (pero **inactiva**) |

### 2.2 Assets Binarios Críticos

| Tipo | Ubicación | Cantidad | Notas |
| :--- | :--- | :--- | :--- |
| **Audio (MP3)** | `src/bin/snd/` | 11 archivos | Incluye `empty.mp3` (usado como source silencioso en la inicialización del Player) |
| **Shaders (GLSL)** | `src/bin/shaders/` | 6 archivos `.shader` | Solo usados por `visualizer.js` (legacy). **No activos** en producción actual |
| **Fonts** | `src/bin/fonts/` | Carpeta de iconfont generada por Gulp | Reemplazada por Material Icons de Google Fonts |
| **Imágenes** | `src/images/` | Varias | Sprites de animación y assets UI |

### 2.3 Estilos (SCSS)

| Archivo | Líneas | Contenido |
| :--- | :--- | :--- |
| `screen.scss` | 789 | Estilos principales: toolbar, settings panel, waveform panel, botones, batch progress, modals |
| `util/_reset.scss` | ~50 | CSS Reset |
| `util/_animation.scss` | ~30 | Keyframes: `sonar-animation` |
| `util/_spinner.scss` | ~40 | Loading spinner SVG styles |
| `fonts/_icons.scss` | ~20 | Iconfont (legacy — no se usa) |

### 2.4 Template (Jade → HTML)

El archivo `index.jade` genera un HTML completo con:
- 2 canvas (`#spectrogram` y `#legend`)
- Toolbar con 7 vistas de cámara + 7 acciones
- Settings panel con tema, geometría, sensibilidad, frecuencia crop, presets
- Waveform timeline panel
- 10 botones de instrumentos (con rutas a .mp3)
- File drop overlay
- Scripts externos: jQuery 2.1.3, Three.js (local `three.min.js`), `bundle.js`, `app.js`

---

## 3. Análisis de Riesgos y Decisiones Clave

### 3.1 ¿Qué archivos se pueden descartar?

| Archivo/Carpeta | Decisión | Justificación |
| :--- | :--- | :--- |
| `3D/visualizer.js` | ❌ **Descartar** | No se importa desde ningún módulo activo. Reemplazado completamente por `three_visualizer.js` |
| `3D/cameracontroller.js` | ❌ **Descartar** | Solo es usado por `visualizer.js` (descartado) |
| `3D/matrix4x4.js` | ❌ **Descartar** | Solo es usado por `visualizer.js` (descartado). Three.js tiene `Matrix4` nativo |
| `o3djs/*.js` (4 archivos) | ❌ **Descartar** | Librería de shaders legacy. Solo usada por `visualizer.js`. Son ~124KB de código muerto |
| `src/bin/shaders/*.shader` | ⚠️ **Archivar** | No se usan activamente, pero conservar en una carpeta `legacy/` por si se necesitan en el futuro |
| `src/bin/fonts/` (iconfont) | ❌ **Descartar** | Ya se usan Material Icons de Google Fonts |
| `gulpfile.js` | ❌ **Descartar** | Reemplazado por Vite |
| jQuery CDN | ❌ **Eliminar** | Reemplazar con `document.querySelector` / `addEventListener` nativo |

### 3.2 ¿Qué archivos se deben conservar íntegros?

| Archivo | Acción |
| :--- | :--- |
| `UI/spectrogram.js` | ✅ **Migrar** — Convertir `require()` → `import`, `module.exports` → `export default`, eliminar `$()` jQuery |
| `UI/player.js` | ✅ **Migrar** — Igual, eliminar la única dependencia de jQuery (`$('#loadingSound')`) |
| `3D/three_visualizer.js` | ✅ **Migrar** — Cambiar `window.THREE` → `import * as THREE from 'three'`, `module.exports` → `export default` |
| `util/util.js` | ✅ **Migrar** — Mismo tratamiento |
| **Todos los archivos `.mp3`** | ✅ **Copiar** a `/public/snd/` |
| `screen.scss` + imports | ✅ **Migrar** — Funcionan directamente con Dart Sass de Vite |

### 3.3 Dependencias jQuery a eliminar

> [!WARNING]
> jQuery se usa extensivamente en `spectrogram.js` y `main.js`. Debemos reemplazar **cada instancia**.  
> Hay aproximadamente **80+ usos** de `$()` distribuidos en estos archivos.

Resumen de patrones a reemplazar:

| Patrón jQuery | Reemplazo nativo |
| :--- | :--- |
| `$('#id')` | `document.getElementById('id')` |
| `$('.class')` | `document.querySelectorAll('.class')` |
| `$(this).addClass('x')` | `this.classList.add('x')` |
| `$('#x').on('click', fn)` | `el.addEventListener('click', fn)` |
| `$('#x').fadeIn()` | CSS transition + `el.classList.add('visible')` |
| `$('#x').hide() / .show()` | `el.style.display = 'none' / 'flex'` |
| `$(window).width()` | `window.innerWidth` |
| `$('#x').val()` | `el.value` |
| `$('#x').text(str)` | `el.textContent = str` |
| `$('#x').css({...})` | `el.style.setProperty(...)` |
| `$('#x').data('attr')` | `el.dataset.attr` |

---

## 4. Fases de Implementación

### Fase 0: Backup y Versionado ✅
- [x] Inicializar repositorio Git
- [x] Subir a GitHub (`AAD002-Dwg/3D_ESPECTOGRAMA`)
- [x] Crear `.gitignore` adecuado

### Fase 1: Scaffolding del Proyecto Vite
- [ ] Crear carpeta `v2/` en el workspace
- [ ] Inicializar con `npm create vite@latest ./ -- --template vanilla`
- [ ] Instalar dependencias:
  ```bash
  npm install three sass
  ```
- [ ] Configurar `vite.config.js` (alias de imports, etc.)
- [ ] Configurar `package.json`:
  ```json
  {
    "scripts": {
      "dev": "vite",
      "build": "vite build",
      "preview": "vite preview"
    }
  }
  ```

### Fase 2: Migración de Assets (Sin Pérdida de Datos)
- [ ] Copiar los 11 archivos `.mp3` a `v2/public/snd/`
- [ ] Copiar imágenes a `v2/public/img/`
- [ ] Archivar shaders en `v2/legacy/shaders/` (referencia futura)
- [ ] Copiar `screen.scss` + `_reset.scss` + `_animation.scss` + `_spinner.scss` a `v2/src/styles/`
- [ ] Verificar que **no falte ningún archivo** comparando con el inventario de la Sección 2

### Fase 3: Conversión del Template (Jade → HTML5)
- [ ] Convertir `index.jade` a `v2/index.html` con HTML5 semántico
- [ ] Actualizar todas las rutas de assets (`bin/snd/` → `/snd/`)
- [ ] Eliminar script tags de jQuery (CDN) y Three.js (local) — Vite los maneja como imports
- [ ] Agregar meta tags SEO (title, description, viewport, favicon)
- [ ] Agregar Google Fonts (Roboto, Poppins) como `<link>` en el `<head>`

### Fase 4: Refactorización de Módulos JS (Corazón de la migración)
> [!CAUTION]
> Esta es la fase más delicada. Cada módulo debe ser migrado **individualmente** y verificado antes de avanzar al siguiente.

**Orden de migración (de menos a más dependencias):**

1. **`util/util.js`** → `v2/src/lib/util.js`
   - Convertir `module.exports` → `export default`
   - Eliminar `window.Util`
   
2. **`UI/player.js`** → `v2/src/lib/player.js`
   - `import Util from './util.js'`
   - Eliminar líneas jQuery (`$('#loadingSound')`) — mover esa lógica al caller
   
3. **`3D/three_visualizer.js`** → `v2/src/lib/three-visualizer.js`
   - `import * as THREE from 'three'` (Versión de npm, no del CDN)
   - Eliminar `window.THREE` check
   - `export default ThreeVisualizer`
   
4. **`UI/spectrogram.js`** → `v2/src/lib/spectrogram.js`
   - Reemplazar **todos** los `$()` con DOM nativo (ver tabla de la Sección 3.3)
   - `import Player from './player.js'`
   - `import ThreeVisualizer from './three-visualizer.js'`
   - `import Util from './util.js'`
   
5. **`main.js`** → `v2/src/main.js`
   - Reescribir como entry point limpio con `import`
   - Eliminar jQuery completamente
   - Mover `requestAnimFrame` polyfill (ya innecesario en navegadores modernos)

### Fase 5: Verificación Funcional
- [ ] **Test 1:** Cargar instrumentos pre-cargados (flute, harp, etc.) — verificar que los MP3 se reproducen
- [ ] **Test 2:** Upload de archivo de audio → waveform timeline aparece con datos correctos
- [ ] **Test 3:** Generación 3D instantánea (FFT offline) → mesh se renderiza correctamente
- [ ] **Test 4:** Cambio de temas (Neon, Cyberpunk, Magma, Ice, Mono) → colores cambian retroactivamente
- [ ] **Test 5:** Geometrías (Linear, Mirrored, Cylinder, Spiral) → se aplican correctamente
- [ ] **Test 6:** Cámara libre (WASD + mouse) → funciona sin conflictos
- [ ] **Test 7:** Cámaras ortográficas (Top, Front, Left, Right, Axo) → siguen la última slice
- [ ] **Test 8:** Export OBJ → descarga archivo válido
- [ ] **Test 9:** Screenshot PNG → captura correcta
- [ ] **Test 10:** Micrófono (live) → funciona con permisos
- [ ] **Test 11:** Drag & Drop de audio → funciona
- [ ] **Test 12:** Settings persisten en `localStorage`

### Fase 6: Pulido Visual (WOW Factor)
- [ ] Tipografía premium: `Inter` o `Outfit` para UI, `Roboto Mono` para datos numéricos
- [ ] Paleta de colores refinada con variables CSS custom
- [ ] Glassmorphism mejorado en toolbar y settings panel
- [ ] Micro-animaciones: hover en botones, transiciones suaves en paneles
- [ ] Loading states mejorados con skeleton screens o shimmer effects
- [ ] Responsive design verificado en móvil

### Fase 7: Despliegue en Render
- [ ] Verificar que `npm run build` genera `/dist` sin errores
- [ ] Push a GitHub
- [ ] Crear servicio **Static Site** en Render:

| Campo | Valor |
| :--- | :--- |
| **Name** | `espectrograma-3d` |
| **Root Directory** | `v2` (o raíz si eliminamos la carpeta legacy) |
| **Build Command** | `npm install && npm run build` |
| **Publish Directory** | `dist` |
| **Node Version** | (la que sea estable, e.g. `20`) |

---

## 5. Estructura de Carpetas Propuesta

```
v2/
├── index.html               # Converted from index.jade
├── vite.config.js            # Vite configuration
├── package.json
├── public/
│   ├── snd/                  # 11 archivos MP3 (flute, harp, birds, etc.)
│   ├── img/                  # Imágenes y sprites
│   └── favicon.ico
├── src/
│   ├── main.js               # Entry point (clean ES6)
│   ├── lib/
│   │   ├── spectrogram.js    # UI logic (jQuery-free)
│   │   ├── player.js         # Web Audio API
│   │   ├── three-visualizer.js  # Three.js 3D engine
│   │   └── util.js           # Audio loading + log scale
│   └── styles/
│       ├── main.scss          # Entry SCSS (imports all)
│       ├── _reset.scss
│       ├── _animation.scss
│       ├── _spinner.scss
│       ├── _toolbar.scss
│       ├── _settings.scss
│       ├── _waveform.scss
│       ├── _buttons.scss
│       └── _variables.scss    # Design tokens
└── legacy/
    └── shaders/              # Archived GLSL shaders (reference)
```

---

## 6. Comparativa Final

| Aspecto | Antes (Legacy) | Después (Vite) |
| :--- | :--- | :--- |
| **Node.js requerido** | v10.x (fin de soporte en 2021) | v20+ (LTS actual) |
| **Bundler** | Gulp 3 + Browserify | Vite 6+ |
| **Tiempo de dev restart** | ~15 seg (full rebuild) | < 100ms (HMR) |
| **jQuery** | Sí (88KB) | No (0KB) |
| **Three.js** | CDN/local genérica | npm, con tree-shaking |
| **Código muerto** | ~700+ líneas (visualizer.js, o3djs) | Eliminado |
| **Weight (JS bundle)** | ~2MB+ sin minificar | < 300KB (estimado, con chunking) |
| **Deploy** | Manual / imposible en Node moderno | Automático en Render |
| **Archivos de audio** | ✅ 11 MP3 | ✅ 11 MP3 (sin cambios) |

---

## 7. Estimación de Tiempo

| Fase | Tiempo estimado |
| :--- | :--- |
| Fase 1: Scaffolding | 15 min |
| Fase 2: Migración assets | 10 min |
| Fase 3: HTML conversion | 20 min |
| Fase 4: Refactorización JS | 60-90 min |
| Fase 5: Testing | 30 min |
| Fase 6: Pulido visual | 30-45 min |
| Fase 7: Deploy Render | 10 min |
| **Total** | **~3-4 horas** |

---

## 8. Próximos Pasos Inmediatos

1. [ ] Aprobar este plan
2. [ ] Ejecutar Fase 1 (crear proyecto Vite en `v2/`)
3. [ ] Ejecutar Fases 2-3 (copiar assets, convertir HTML)
4. [ ] Ejecutar Fase 4 iterativamente (módulo por módulo)
5. [ ] Verificar con pruebas funcionales (Fase 5)
6. [ ] Pulir y desplegar (Fases 6-7)

> [!NOTE]
> El código legacy se mantiene intacto en `chrome-music-lab-master/` durante toda la migración.  
> Solo eliminamos la carpeta legacy una vez que la versión `v2/` esté 100% funcional y verificada.
