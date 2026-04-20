# Plan de Modernización y Despliegue en Render: Espectrograma 3D

Este documento detalla la hoja de ruta para migrar la aplicación actual de **Chrome Music Lab (Spectrogram)** a un stack moderno basado en **Node.js + Vite**, optimizado para el despliegue en **Render**.

## 1. Objetivos del Proyecto
*   **Modernización:** Eliminar Gulp v3 y dependencias de 2016.
*   **Rendimiento:** Carga instantánea del espectrograma y mejor procesamiento de audio en tiempo real.
*   **Estética:** Diseño premium con efectos "Glow", micro-animaciones y tipografía moderna.
*   **Despliegue:** Integración continua con Render (Static Site).

---

## 2. Nueva Arquitectura Sugerida
*   **Bundler:** [Vite](https://vitejs.dev/) (Sustituye a Gulp y Browserify).
*   **UI:** Vanilla JS (ES6+) para máximo rendimiento.
*   **Estilos:** Sass (Dart Sass) con variables CSS modernas.
*   **Procesamiento:** Web Audio API (Analizado directamente en el cliente).
*   **Renderizado:** Three.js / Canvas 2D optimizado.

---

## 3. Fases de Implementación

### Fase 1: Inicialización del Entorno
1.  Crear una nueva carpeta para la versión moderna.
2.  Ejecutar `npm init -y` e instalar dependencias esenciales:
    ```bash
    npm install vite sass three
    ```
3.  Configurar `package.json` con los scripts de Vite:
    ```json
    "scripts": {
      "dev": "vite",
      "build": "vite build",
      "preview": "vite preview"
    }
    ```

### Fase 2: Migración y Refactorización
1.  **Templates:** Convertir `src/jade/*.jade` a `index.html`.
2.  **Estilos:** Migrar `src/sass/screen.scss` a una estructura de componentes Sass moderna.
3.  **Lógica JS:** 
    *   Reemplazar `require()` por `import`.
    *   Mover lógica de carga de archivos (DND) a módulos independientes.
4.  **Assets:** Mover `src/images/` y archivos de audio a `/public`.

### Fase 3: Diseño Premium (WOW Factor)
*   **Paleta de Colores:** Usar gradientes HSL (Electrified Purples & Cyans).
*   **Efecto Crystal:** Aplicar `backdrop-filter: blur()` en los menús de control.
*   **Animaciones:** GSAP o CSS Transitions para suavizado de la interfaz.

### Fase 4: Despliegue en Render
1.  Subir el código a un nuevo repositorio de GitHub.
2.  Conectar a Render como **Static Site**.
3.  Configurar:
    *   **Build Command:** `npm run build`
    *   **Publish Directory:** `dist`

---

## 4. Comparativa de Implementación

| Característica | Estado Actual (Legacy) | Estado Propuesto (Vite) |
| :--- | :--- | :--- |
| **Node Version** | v10.x (Crítico) | Última estable (v20+) |
| **Tiempo de Build** | ~15-30 segundos | < 2 segundos |
| **Peso total** | ~5MB (JS bundle) | < 500kb (Chunking dinámico) |
| **Interactividad** | JQuery | Vanilla JS / Event Listeners |

---

## 5. Próximos Pasos Inmediatos
1. [ ] Crear estructura de carpetas en `espectrograma-3d-v2`.
2. [ ] Instalar dependencias de Vite.
3. [ ] Realizar la primera prueba de build.

> [!NOTE]
> Al separar `audio_arquitectura.py` del proyecto, reducimos la complejidad del despliegue a un solo servicio estático gratuito en Render.
