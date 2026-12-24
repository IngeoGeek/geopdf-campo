# GeoPDF Campo

App para el celular que abre planos PDF georreferenciados (ArcMap, ArcGIS Pro, QGIS) y muestra encima la posición del GPS, el rumbo de la brújula y las coordenadas. Funciona sin internet.

**Instalar:** https://ingeogeek.github.io/geopdf-campo/

Creado por Osney Izaquita.

## Qué hace

- **Plano:** posición con su error, coordenadas en el sistema del plano, giro con la brújula, capas del PDF, imágenes con archivo de mundo y georreferenciación a mano con tres o más puntos.
- **Brújula:** norte verdadero, magnético o de cuadrícula; rumbo y buzamiento de planos; tendencia e inmersión de líneas; calibración contra otra brújula o contra el sol.
- **Registro:** puntos con fotos y notas, distancias, áreas y recorridos.
- **Salida:** KMZ, Shapefile, Excel, GPX, GeoJSON, CSV y fotos estampadas con la coordenada.
- **Entrada:** SHP en ZIP, KML, KMZ, GPX, GeoJSON y CSV.
- **Coordenadas:** convertidor con unos 5.900 sistemas EPSG, entre ellos Origen Nacional (9377), los orígenes MAGNA, los del datum Bogotá con sus transformaciones regionales, los planos cartesianos urbanos y UTM.
- **Respaldo:** un archivo `.geocampo` con planos, registros y fotos para pasar a otro celular.

Los planos, los puntos y las fotos se guardan en el celular. No hay servidor.

## Límites

- El GPS de un celular tiene un error normal de 3 a 10 metros a cielo abierto. No sirve para amojonar ni para topografía.
- La brújula depende del magnetómetro del celular; conviene compararla con una de geólogo.
- Con la pantalla apagada el navegador detiene el GPS. Para grabar con el celular guardado está el modo bolsillo: pantalla negra, toques bloqueados y GPS activo.

## Trabajar en el código

```bash
npm ci
npm run build      # sitio en dist/
npm test           # cálculos: coordenadas, geodesia, brújula y formatos
npm run e2e        # app completa en un celular simulado (necesita Chromium y GDAL)
npm run publicar   # sube dist/ a la rama gh-pages
```

La ruta de Chromium se indica con la variable `CHROME`.

| Carpeta | Contenido |
|---|---|
| `src/core` | Cálculos sin interfaz: lectura del PDF, georreferencia, coordenadas, brújula, geoide, exportación |
| `src/app` | La app |
| `src/landing` | La portada con el botón de instalar |
| `src/sw.js` | Funcionamiento sin internet y actualizaciones |
| `scripts` | Construcción, publicación y generación de datos (EPSG, WMM, geoide, íconos) |
| `tests` | Pruebas y PDF de prueba con sus coordenadas conocidas |

El plano de ejemplo y los PDF de prueba tienen datos ficticios.

## Trabajos de otras personas

pdf.js (Apache 2.0), proj4js (MIT), fflate (MIT), íconos Lucide (ISC), letra B612 (OFL), malla EGM96 de egm96-universal (MIT), definiciones EPSG de PROJ y modelo magnético WMM2025 (NOAA/BGS). El texto de las licencias va en `app/licencias.txt` del sitio.
