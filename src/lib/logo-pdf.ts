import type { jsPDF } from 'jspdf';

/** Dibuja el logo sin deformarlo dentro de una caja, pegado a la derecha. Devuelve lo que ocupa (0 si no hay logo). */
export function drawLogoRight(pdf: jsPDF, logo: string | undefined, xRight: number, y: number, maxW = 42, maxH = 17): { w: number; h: number } {
  if (!logo) return { w: 0, h: 0 };
  const { width, height } = pdf.getImageProperties(logo);
  const r = Math.min(maxW / width, maxH / height);
  const w = width * r;
  const h = height * r;
  pdf.addImage(logo, 'PNG', xRight - w, y, w, h, 'logo', 'FAST');
  return { w, h };
}

/** Un logo guardado que no sea un PNG válido no debe impedir generar el PDF. */
export function validLogo(logo: string | undefined): string | undefined {
  return logo?.startsWith('data:image/png;base64,') ? logo : undefined;
}
