import sharp from 'sharp';

/** Imágenes de prueba generadas en memoria (sin fixtures binarios en el repo). */

export const jpegWithExif = (width = 2400, height = 1600): Promise<Buffer> =>
  sharp({ create: { width, height, channels: 3, background: '#c0392b' } })
    .withExif({ IFD0: { Make: 'CamaraPrueba', Model: 'X1' }, IFD3: { GPSLatitudeRef: 'N' } })
    .jpeg()
    .toBuffer();

export const smallPng = (): Promise<Buffer> =>
  sharp({ create: { width: 300, height: 200, channels: 4, background: '#2980b9ff' } })
    .png()
    .toBuffer();

/** HTML con extensión y Content-Type de imagen: el clásico disfraz. */
export const htmlDisguisedAsJpeg = (): Buffer =>
  Buffer.from('<html><body><script>alert(1)</script></body></html>');

/** SVG: puede llevar <script>. Sharp lo sabe leer, por eso tiene que rechazarlo la allowlist. */
export const svgWithScript = (): Buffer =>
  Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><script>alert(1)</script><rect width="10" height="10"/></svg>',
  );
