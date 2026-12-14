# iFlow Doc

Genera la documentación técnica y funcional de iFlows y paquetes de **SAP Integration Suite (Cloud Integration)** a partir de su export (`.zip`).

Abre `dist/iflow-doc.html` en el navegador (doble clic, no requiere instalación), arrastra uno o varios `.zip` y exporta a **Word (.docx)**, **PDF**, **HTML** o **Markdown**.

## Qué documenta automáticamente

| Área | Contenido |
|---|---|
| Resumen | Origen → pasos clave → destino, redactado a partir del iFlow |
| Sistemas | Adaptadores de entrada y salida, endpoint, autenticación, roles, timeouts, reintentos, Cloud Connector |
| Diagrama | El flujo tal como está en el editor de CPI (usa las coordenadas guardadas en el `.iflw`) |
| Pasos | En orden de ejecución, por proceso (principal, local y de errores): Content Modifier (headers, properties, body), routers con sus condiciones, multicast, Data Store, XML Modifier, Request-Reply... |
| Mapeos | Message Mappings traducidos a reglas legibles: value mappings, fechas, condiciones, concat/substring, properties, tablas Fix Values. XSLT con sus plantillas y comentarios |
| Groovy | Qué lee y escribe (properties, headers, body), logs y adjuntos, credenciales usadas, excepciones, comentarios del autor y el código |
| Configuración | Parámetros externalizados (los secretos nunca se muestran) |
| Dependencias | Script Collections, Value Mappings, credenciales, Data Stores y roles |
| Hallazgos | Revisión automática de seguridad, robustez y limpieza (ver abajo) |

Lo que no está en el iFlow se completa en el formulario: qué hace en términos de negocio, por qué existe, responsable, volumen, gestión de errores y reprocesos, soporte e historial. También se pueden añadir notas por paso, mapeo y script.

### Paquetes

Se pueden cargar varios iFlows sueltos o el **export de un paquete completo** (Design → paquete → *Export*). El documento de paquete añade una portada con el objetivo del paquete, la tabla de iFlows, un mapa de sistemas, la matriz de dependencias compartidas y los hallazgos consolidados, y detrás la documentación de cada iFlow.

Si el paquete incluye **Script Collections** o **Value Mappings**, se usan para documentar los scripts externos y mostrar las tablas de valores de cada mapeo.

### Hallazgos que detecta

- Credenciales en texto plano en parámetros externalizados o en el código Groovy
- Scripts que guardan contraseñas en properties o vuelcan todas las properties al log
- Endpoints `http://` sin TLS (diferencia entre tráfico vía Cloud Connector o directo)
- Data Stores sin cifrar y adaptadores sender sin autenticación
- Proceso sin Exception Subprocess
- Scripts o librerías de funciones referenciados que no están en el export
- Mapeos, scripts y esquemas que no se usan
- Pasos con el nombre por defecto o que parecen de pruebas

## Seguridad

La herramienta está pensada para documentar iFlows de clientes sin exponer sus datos:

- **Procesamiento 100 % local.** No hay servidor: el zip se lee en memoria en el navegador de quien lo usa.
- **Sin red.** La página declara una Content Security Policy con `connect-src 'none'`: el navegador bloquea cualquier conexión saliente, aunque el código intentara hacerla.
- **Sin dependencias de terceros.** El lector y el escritor ZIP, el generador de Word y los diagramas están escritos aquí (unas 2.500 líneas legibles). No se carga nada de CDNs.
- **Secretos.** Los parámetros con nombre de contraseña, token o clave se muestran siempre como `••••••`.
- **Enmascarado opcional.** La opción «Enmascarar hosts» sustituye en el documento hosts, IPs, correos y usuarios técnicos por marcadores (`<host-1>`, `<usuario>`). Se recomienda activarla si el documento sale del equipo.
- **Notas.** Solo los textos que escribe el usuario se guardan en el navegador (`localStorage`). «Guardar notas» descarga un JSON que contiene **únicamente** esas notas, no el contenido de los iFlows. «Borrar todo» lo elimina.
- **Clasificación.** El documento lleva una marca (Uso interno, Confidencial...) en la cabecera.

> No subas exports reales de iFlows a este repositorio: el `.gitignore` de esta carpeta excluye `*.zip` e `*.iflw`.

## Cómo compartirla con el equipo

Hay tres opciones, de menos a más infraestructura:

1. **Fichero único.** Distribuye `dist/iflow-doc.html` por SharePoint, Teams o una carpeta compartida. Cada persona lo abre en su navegador.
2. **Web interna estática.** Publica `dist/iflow-doc.html` en cualquier servidor estático interno o en el HTML5 Application Repository de SAP BTP. Sigue sin backend: los datos no llegan al servidor.
3. **Versión BTP (evolución).** CAP + SAPUI5 en BTP, con login IAS/XSUAA, notas compartidas en HANA Cloud, roles por paquete, descarga directa desde el tenant con un usuario de solo lectura, y explicaciones con IA a través del Generative AI Hub de SAP AI Core, enmascarando los datos antes de enviarlos. Los módulos `parser`, `analysis` y `docgen` se pueden reutilizar tal cual en el frontend UI5.

## Desarrollo

```
iflow-doc/
├── index.html        # versión de desarrollo (carga los ficheros de js/ y css/)
├── css/styles.css
├── js/
│   ├── zip.js        # lector ZIP (DecompressionStream nativo)
│   ├── parser.js     # .iflw, parámetros, paquetes, Value Mappings, Script Collections
│   ├── analysis.js   # mapeos, Groovy, XSLT, descripción de pasos, hallazgos
│   ├── diagram.js    # diagrama del iFlow y mapa de sistemas (SVG)
│   ├── docgen.js     # modelo del documento → HTML / Markdown
│   ├── docx.js       # → Word .docx (escritor ZIP + WordprocessingML)
│   └── app.js        # interfaz
├── build.mjs         # empaqueta todo en dist/iflow-doc.html
└── dist/iflow-doc.html
```

Tras cambiar el código, regenera el fichero único:

```bash
node build.mjs
```

Navegadores soportados: Chrome/Edge 80+, Firefox 113+ y Safari 16.4+ (los que tienen `DecompressionStream`).
