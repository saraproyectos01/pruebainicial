# Atlas del Cuerpo Humano · Biología y Simulación 3D

Aplicación web interactiva de anatomía humana en 3D en tiempo real construida con **HTML5, CSS3, JavaScript (ES Modules)** y **Three.js** (`OrbitControls`, `GLTFLoader`, `RoomEnvironment`). Diseñada con estética oscura glassmorphism, soporte táctil multipunto y diseño adaptable para escritorio, tabletas y teléfonos móviles en orientación vertical u horizontal.

---

## ✨ Características principales

- **Panel Explorar**:
  - Buscador instantáneo de más de **600 estructuras anatómicas** en español y nomenclatura científica latina.
  - Miniaturas circulares de **Órganos en 3D** (*Corazón*, *Cerebro*, *Pulmones*).
  - Pestañas **Sistemas** (*Esqueleto*, *Músculos*, *Órganos*, *Venoso / Linfático*, *Todos*), **Regiones** (*Cabeza y Cuello*, *Tórax*, *Abdomen*, *Pelvis*, *Extremidad Superior*, *Extremidad Inferior*) y **Capas** (control individual de opacidad + *Modo Rayos X*).
  - Contador dinámico en tiempo real de **Estructuras visibles**.
  - **Modo Aprender** (cuestionario interactivo conectado al visor 3D) y **Etiquetas inteligentes** proyectadas sobre la escena.
- **Vista de Cuerpo Completo**:
  - Animación inicial donde los huesos aparecen dispersos en el espacio y se ensamblan automáticamente en el esqueleto.
  - Perspectivas rápidas (**Frente**, **Atrás**, **Lado**, **Perspectiva**) y selector **Masculino / Femenino** (con anatomía reproductiva pélvica diferenciada).
  - **Vista explosionada** con botón *Separar estructuras*, deslizador `0%–100%`, contador de piezas y botón *Volver a armar*.
- **Vista Dedicada de Órganos (Corazón, Cerebro, Pulmones)**:
  - Modelos centrados con animación fisiológica sutil (latido cardíaco, respiración pulmonar), giro automático, puntos interactivos (**hotspots** azules y amarillos con tooltips descriptivos), tarjeta clínica lateral con borde coral y modal *Calificar*.
- **Rendimiento y Carga Modular**:
  - Carga bajo demanda (*lazy loading*) de archivos `.glb` optimizados y simplificados (*mesh decimation + quantization* mediante `gltf-transform` y `meshoptimizer`), iluminación con environment map (`RoomEnvironment`), sombras suaves (`PCFSoftShadowMap`) y fallback procedural automático si se abre sin servidor o si falta algún `.glb`.

---

## 🚀 Cómo ejecutar con un servidor local

Los módulos ES y la carga de archivos `.glb` / `.json` requieren servir la carpeta mediante HTTP local (no abrir directamente como `file://`).

### Opción 1: Node.js (`serve`)
```bash
npx serve . -l 3000
```
*(No uses `-s`, ya que este repositorio tiene múltiples proyectos en subcarpetas y `-s` redirige todas las rutas al `index.html` raíz).*

Luego abre en tu navegador: `http://localhost:3000/atlas-cuerpo-humano/`

### Opción 2: Python
```bash
python -m http.server 8000
```
Luego abre: `http://localhost:8000/atlas-cuerpo-humano/`

### Opción 3: VS Code Live Server
Haz clic derecho sobre `index.html` y selecciona **Open with Live Server**.

---

## 🔄 Cómo reemplazar modelos `.glb`

Todos los modelos residen en `/assets/models/`:
- `skeleton.glb`, `muscles.glb`, `vessels.glb`, `bladder.glb`, `heart.glb`, `brain.glb`, `lungs.glb`, `liver.glb`, `kidneys.glb`, `stomach.glb`, `intestines.glb`, `reproductive.glb`

La lógica de carga en `js/modelLoader.js` lee los nombres de malla mapeados en `assets/data/structures.json` y cuenta con geometría procedural de respaldo, permitiendo actualizar cualquier `.glb` conservando los nombres de nodo sin modificar el resto del código.

---

## 📜 Atribución de Licencias (CC BY-SA / CC BY 4.0)

Los modelos anatómicos 3D utilizados en este proyecto provienen de fuentes abiertas y han sido simplificados/cuantizados a formato `.glb` para ejecución fluida en navegadores móviles y de escritorio:

1. **BodyParts3D / Anatomography** — © *The Database Center for Life Science (DBCLS)*.  
   - Trabajo original: Mitsuhashi et al., *"BodyParts3D: 3D structure database for anatomical concepts"*, Nucleic Acids Research 37 (2009), D782–D785. DOI: `10.1093/nar/gkn613`.  
   - Licencias aplicables según conjunto de piezas:  
     - **Creative Commons Attribution-ShareAlike 2.1 Japan (CC BY-SA 2.1 JP)**: <https://creativecommons.org/licenses/by-sa/2.1/jp/deed.en> (*skeleton, muscles, vessels, lungs, liver, intestines*).  
     - **Creative Commons Attribution 4.0 International (CC BY 4.0)**: <https://creativecommons.org/licenses/by/4.0/> (*heart, brain, bladder, kidneys, stomach*).
2. **Z-Anatomy & OrganUI Adaptations** — Adaptaciones web-ready de mallas BodyParts3D / HuBMAP bajo licencias **CC BY-SA / CC BY 4.0** (<https://www.z-anatomy.com/> y <https://github.com/organui>).
3. **Human Reference Atlas (HuBMAP) — 3D Reference Organ Set for Female (`reproductive.glb`)**: Kristen Browne y Heidi Schlehlein (2023), DOI: `10.48539/HBM352.BTSQ.586`, licencia **CC BY 4.0**.

*Nota: Las adaptaciones y modelos derivados mantienen las mismas condiciones de atribución y compartir igual (ShareAlike).*

