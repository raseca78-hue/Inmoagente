/** Paso entre archivos de imagen y el escáner (necesita un lienzo del navegador). */
import { detectarHoja, enderezar, fotoEntera, limpiar, type Esquinas, type Imagen } from './escaner';
import { encajar, FotosError, LADO_MAX } from './fotos-pdf';

/** Con esto se lee bien la letra pequeña y cabe en la memoria de cualquier móvil. */
const LADO_FOTO = 2600;

export async function leerFoto(file: Blob): Promise<Imagen> {
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new FotosError('Una de las fotos no se puede leer. Usa JPG, PNG o HEIC.');
  }
  const t = encajar(bmp.width, bmp.height, LADO_FOTO, LADO_FOTO);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(t.w));
  c.height = Math.max(1, Math.round(t.h));
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new FotosError('Este navegador no puede preparar las fotos.');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  const { data, width, height } = ctx.getImageData(0, 0, c.width, c.height);
  return { data: data as Uint8ClampedArray<ArrayBuffer>, width, height };
}

export async function aJpeg(img: Imagen, calidad = 0.85): Promise<Blob> {
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const ctx = c.getContext('2d');
  if (!ctx) throw new FotosError('Este navegador no puede preparar las fotos.');
  ctx.putImageData(new ImageData(img.data, img.width, img.height), 0, 0);
  const blob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/jpeg', calidad));
  if (!blob) throw new FotosError('No se ha podido preparar una de las fotos.');
  return blob;
}

/** Recorta, endereza y (si se quiere) blanquea el papel. */
export async function prepararHoja(img: Imagen, q: Esquinas, blanquear: boolean): Promise<Blob> {
  const recta = enderezar(img, q, LADO_MAX);
  return aJpeg(blanquear ? limpiar(recta) : recta);
}

/** Lo mismo sin preguntar: si no encuentra la hoja, usa la foto entera. */
export async function prepararSola(file: Blob, blanquear: boolean): Promise<Blob> {
  const img = await leerFoto(file);
  return prepararHoja(img, detectarHoja(img) ?? fotoEntera(img.width, img.height), blanquear);
}
