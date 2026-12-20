# Precios de Coto → Excel

Este programa entra a **coto.com.ar**, junta el nombre y el precio de **todos los productos** de la tienda online y los guarda en un archivo de **Excel**, ordenados por categoría y subcategoría (por ejemplo *Almacén → Golosinas*, *Frescos → Quesos*, *Limpieza → Lavado*).

Lo podés ejecutar cuando quieras con un doble clic, o dejarlo programado para que lo haga solo **todos los días**.

---

## ¿Cómo es el Excel?

Cada día se crea un archivo nuevo dentro de la carpeta `output`, con la fecha en el nombre:

```
output\coto_2026-10-28.xlsx
```

Adentro hay varias pestañas (abajo de todo en Excel):

- **Resumen**: cuántos productos hay en cada subcategoría, la fecha y hora de la descarga.
- **Una pestaña por categoría**: Almacén, Bebidas, Frescos, Congelados, Limpieza, Perfumería, Electro, Textil, Hogar, Aire Libre.

En cada pestaña de categoría, las columnas son:

| Columna | Qué significa |
|---|---|
| **Subcategoría** | Por ejemplo "Golosinas", "Snacks", "Quesos". |
| **Producto** | El nombre del producto tal como aparece en la web. |
| **Precio** | El precio normal. |
| **Promo** | Si tiene oferta, cuál es (por ejemplo "3x2 – Llevando 3"). Vacío si no tiene. |
| **Precio promo** | El precio con la oferta aplicada (por unidad). |
| **Precio x unidad** | El precio de referencia por kilo, por 100 gramos, por litro o por unidad. |
| **Unidad** | A qué corresponde el "Precio x unidad" (por ejemplo "1 Kilo" o "100 Gramos"). |
| **Marca** | La marca del producto. |
| **EAN** | El código de barras. Sirve para comparar el mismo producto entre días. |
| **SKU** | El código interno de Coto. |
| **URL** | Link para abrir el producto en la web (hacé clic). |

> **Tip:** la primera fila tiene flechitas para filtrar. Hacé clic en la flechita de "Subcategoría" para ver solo, por ejemplo, Golosinas.

> **Nota:** los precios son los de la tienda online de Coto (la sucursal que la web muestra por defecto). En algunas sucursales físicas pueden variar.

---

## Paso 1 — Instalación (se hace una sola vez)

### 1.1 Instalar Node.js

Node.js es el programa que hace funcionar este scraper. Es gratis y seguro.

1. Entrá a **https://nodejs.org**
2. Hacé clic en el botón grande que dice **"LTS"** (o "Download Node.js LTS").
3. Abrí el archivo que se descargó y hacé clic en **Siguiente / Next** en todas las pantallas, dejando todo como viene.
4. Cuando termine, **reiniciá la computadora** (así Windows lo reconoce).

### 1.2 Preparar el programa

1. Poné la carpeta de este programa en algún lugar fijo, por ejemplo en **Documentos**. (Si te la pasaron como `.zip`, hacé clic derecho → **Extraer todo**.)
2. Abrí la carpeta.
3. Hacé **doble clic en `instalar.bat`**.
4. Se abre una ventana negra. Esperá hasta que diga **"Instalacion completa"** y apretá cualquier tecla para cerrarla.

> Si Windows muestra un cartel azul que dice *"Windows protegió su PC"*, hacé clic en **Más información** → **Ejecutar de todas formas**.

---

## Paso 2 — Descargar los precios ahora

1. Hacé **doble clic en `ejecutar.bat`**.
2. Se abre una ventana negra que va mostrando el progreso (qué categoría y qué página está leyendo). **No la cierres.**
3. Tarda aproximadamente **entre 5 y 15 minutos** (va despacio a propósito, para no saturar la web de Coto y que no nos bloquee).
4. Al terminar dice **"Done"** y se abre sola la carpeta `output` con el Excel nuevo.

---

## Paso 3 — Que se ejecute solo todos los días

1. Hacé **doble clic en `programar-diario.bat`**.
2. Te pregunta a qué hora querés que se ejecute. Escribí la hora (por ejemplo `08:00`) y apretá **Enter**. Si apretás Enter sin escribir nada, queda a las 8 de la mañana.
3. Debería decir **"Listo"**.

Desde ese momento, todos los días a esa hora se crea un Excel nuevo en la carpeta `output`, sin abrir ninguna ventana.

- **La computadora tiene que estar prendida.** Si a esa hora estaba apagada, se ejecuta apenas la prendas.
- **Para verificar que quedó programado:** abrí el menú Inicio, buscá **"Programador de tareas"**, y en la lista de la izquierda tocá "Biblioteca del Programador de tareas". Tiene que aparecer **CotoScraper**.
- **Para cambiar la hora:** volvé a hacer doble clic en `programar-diario.bat` y poné la nueva hora.
- **Para dejar de ejecutarlo todos los días:** doble clic en `quitar-programacion.bat`.

> ⚠️ Si movés la carpeta del programa a otro lugar, tenés que volver a hacer el Paso 3.

---

## Preguntas frecuentes / problemas

**La ventana negra se abre y se cierra enseguida.**
Probablemente Node.js no está instalado o no reiniciaste la PC después de instalarlo. Repetí el paso 1.1.

**Dice "No se encontro Node.js".**
Igual que el punto anterior: instalá Node.js y reiniciá.

**No apareció ningún Excel.**
Abrí la carpeta `logs`. Ahí hay un archivo de texto por día (`scrape_FECHA.log`) con todo lo que pasó. Si al final dice `ERROR`, la causa suele ser:
- No había internet en ese momento → volvé a ejecutarlo.
- La web de Coto cambió su forma de funcionar → el programa necesita una actualización; pasale ese archivo de log a quien te dio el programa.

**Aparecen mensajes con "!" mientras corre (por ejemplo "waiting 4s").**
Es normal: la web pidió ir más despacio y el programa espera y reintenta solo.

**Los números del Excel no coinciden exactamente con la web.**
Los precios cambian durante el día y algunas ofertas dependen del medio de pago. El Excel refleja el momento en que se descargó (ver la pestaña *Resumen*).

**¿Qué significan "Precio promo" y "Precio x unidad"?**
- *Precio promo*: lo que te sale cada unidad si aprovechás la oferta (por ejemplo, en un 3x2 es el precio dividido por la cantidad que llevás).
- *Precio x unidad*: sirve para comparar productos de distinto tamaño, por ejemplo cuánto sale el kilo o los 100 gramos.

**¿Ocupa mucho espacio?**
Cada Excel pesa unos pocos MB. Podés borrar los viejos de la carpeta `output` cuando quieras.

---

## Para técnicos

- Requiere Node.js 18+. `npm install` y luego `npm run scrape`.
- Usa la API JSON del sitio (no parsea HTML): 1 pedido para el árbol de categorías + páginas de 200 productos por categoría principal (~200 pedidos en total). Si una categoría supera el límite de 10.000 resultados de la API (hoy, Textil), se consulta por subcategoría.
- Pedidos secuenciales con ~1–1,5 s de pausa, reintentos con espera exponencial ante 429/5xx.
- Configuración (pausas, sucursal, etc.) en `src/config.js`.
- `npm run schedule:install` / `npm run schedule:remove` para la tarea programada de Windows.
