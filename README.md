# Precios de Coto

Este programa junta los precios de los **productos de la tienda online de Coto** (coto.com.ar) y los muestra en una **página web que corre en tu propia PC**. Podés ver la lista de productos, buscar por nombre, filtrar por categoría o precio, y ver solo lo que está en oferta.

Cada día el programa descarga los precios de nuevo y los guarda, así podés comparar cómo cambian con el tiempo.

---

## Paso 1: Instalación (se hace una sola vez)

### 1.1 Instalar Node.js

Node.js es el programa que hace funcionar esta aplicación. Es gratis y seguro.

1. Entrá a **https://nodejs.org**
2. Hacé clic en el botón grande que dice **"LTS"** (o "Download Node.js LTS"). Tiene que ser la **versión 22 o más nueva**.
3. Abrí el archivo que se descargó y hacé clic en **Siguiente / Next** en todas las pantallas, dejando todo como viene.
4. Cuando termine, **reiniciá la computadora** (así Windows lo reconoce).

### 1.2 Preparar el programa

1. Poné la carpeta de este programa en algún lugar fijo, por ejemplo en **Documentos**. (Si te la pasaron como `.zip`, hacé clic derecho → **Extraer todo**.)
2. Abrí la carpeta.
3. Hacé **doble clic en `instalar.bat`**.
4. Se abre una ventana negra. Esperá hasta que diga **"Instalacion completa"** y apretá cualquier tecla para cerrarla.

> Si Windows muestra un cartel azul que dice *"Windows protegió su PC"*, hacé clic en **Más información** → **Ejecutar de todas formas**. Es normal para programas que no están firmados por una empresa grande.

Si la ventana te dice que la versión de Node.js es muy vieja, instalá la última versión LTS desde nodejs.org y reiniciá la PC.

---

## Paso 2: Abrir la aplicación

1. Hacé **doble clic en `ejecutar.bat`**.
2. Se abre una ventana negra. **Dejala abierta mientras uses la aplicación.**
3. Cuando el programa esté listo, se abre solo el navegador con la página de precios (la dirección es `http://localhost:3000`).
4. Para **cerrar la aplicación**, cerrá la ventana negra.

> La aplicación solo se puede ver desde esta PC. Nadie más de tu red puede entrar.

### ¿Qué pasa la primera vez del día?

Si hoy todavía no hay precios guardados, la aplicación empieza a descargarlos **en segundo plano**. Tarda unos **5 a 10 minutos**. Mientras tanto, la página muestra los últimos precios que ya tenía guardados (de otro día) y avisa que está actualizando.

Cuando termina, aparece un botón para **cambiar a la fecha de hoy**. No tenés que hacer nada más.

> Si la aplicación no se usa un día, ese día queda sin precios. Y los días pasados **no se pueden recuperar después**, porque la web de Coto muestra solo los precios de hoy.

---

## Cómo usar la página

- **Dos vistas:** *Ofertas* (solo productos en oferta) y *Todos los productos*.
- **Fecha:** el selector de fecha te muestra los precios guardados de un día determinado. Si no hay datos para ese día, la página te lo avisa.
- **Filtros:** por nombre, categoría, subcategoría, precio mínimo y máximo, y si está en oferta o no.
- **Ordenar:** podés ordenar la lista por precio, nombre, etc.
- **Botón "Actualizar datos":** descarga los precios de nuevo y reemplaza los de hoy.
  - Si la descarga falla, se mantienen los datos anteriores.
  - Si falla una descarga automática, se vuelve a intentar cuando abras o recargues la página, pasados 15 minutos. Con el botón podés reintentar enseguida.

> **¿Qué cuenta como "en oferta"?** Cualquier producto que tenga alguna promo: descuento con un banco (por ejemplo "1 Pago 15%") o promos como "2x1". Los filtros de precio mínimo y máximo usan el precio con la promo cuando el producto está en oferta.

---

## Guardar una copia de seguridad

Todos los datos están en la carpeta `data`, dentro de la carpeta del programa (el archivo es `data\coto.db`). Cada día ocupa entre **10 y 20 MB** aproximadamente.

Para hacer una copia:

1. Cerrá la aplicación (la ventana negra).
2. Copiá la carpeta `data` a otro lugar (un pendrive, otra carpeta, la nube).

Hacelo con la aplicación cerrada, así la copia queda completa.

> Los archivos de Excel que el programa generaba antes, en la carpeta `output`, no se tocan. Podés dejarlos o borrarlos.

---

## Preguntas frecuentes / problemas

**La ventana negra se abre y se cierra enseguida.**
Probablemente Node.js no está instalado o no reiniciaste la PC después de instalarlo. Repetí el paso 1.1.

**Dice "No se encontro Node.js".**
Instalá Node.js desde nodejs.org (versión 22 o más nueva), reiniciá la PC y volvé a intentar.

**Dice "Falta la carpeta node_modules".**
Ejecutá primero `instalar.bat` y después `ejecutar.bat`.

**No se abre el navegador.**
Abrilo a mano y escribí `http://localhost:3000` en la barra de direcciones.

**La página dice que no hay datos para hoy.**
Esperá unos minutos: la descarga automática está en curso. Si no empieza, apretá **"Actualizar datos"**.

**Aparece un error durante la descarga.**
Puede ser que no haya internet en ese momento. Revisá la conexión y apretá **"Actualizar datos"** de nuevo. Si el error sigue, pasale el mensaje a quien te dio el programa.

**Los precios no coinciden exactamente con la web de Coto.**
Los precios cambian durante el día y algunas ofertas dependen del medio de pago. La página muestra los precios del momento en que se descargaron.

**¿Qué significan "Precio promo" y "Precio x unidad"?**
- *Precio promo*: lo que te sale cada unidad si aprovechás la oferta (por ejemplo, en un 2x1 es el precio dividido por la cantidad que llevás).
- *Precio x unidad*: sirve para comparar productos de distinto tamaño, por ejemplo cuánto sale el kilo, el litro o los 100 gramos.

---

## Para técnicos

- Requiere **Node.js 22 o más nuevo**. Instalación: `npm install`. Arranque: `npm start` (ejecuta `node src/server.js`).
- Escucha en `http://localhost:3000` (solo la propia PC). Variables de entorno: `PORT` (puerto) y `COTO_DB` (ruta de la base SQLite, por defecto `data\coto.db`). `COTO_OPEN=1` abre el navegador cuando el servidor está listo (lo usa `ejecutar.bat`).
- Base de datos: SQLite con `better-sqlite3`, un registro por producto y por día. Se reemplaza el día completo en cada descarga.
- Stack: Fastify en el backend; HTML, CSS y JavaScript sin frameworks en `public/`. Código del servidor en `src/` (`server.js`, `app.js`, `scraper/`, `db/`).
- El scraper usa la API JSON del sitio: pedidos secuenciales con una pausa de 1 a 1,5 s, unos 200 pedidos por descarga (unos 5 a 10 minutos). Reintentos con espera exponencial ante 429 y 5xx.
- Tests: `npm test`.
