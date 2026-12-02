/**
 * Reduz uma foto no próprio celular antes de enviar: lado maior até
 * `maxSide` px, JPEG. Uma foto do iPhone (3–5 MB) vira ~300 KB — o envio
 * fica rápido em internet fraca e 5 fotos cabem no limite de ~4,5 MB por
 * requisição da Vercel. Se o navegador não conseguir ler a imagem, devolve
 * o arquivo original (o servidor ainda valida tipo e tamanho).
 */
export async function compressImage(file: File, maxSide = 1600, quality = 0.82): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const width = Math.round(bitmap.width * scale);
    const height = Math.round(bitmap.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close?.();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (!blob) return file;
    const name = file.name.replace(/\.[^.]+$/, "") + ".jpg";
    return new File([blob], name, { type: "image/jpeg" });
  } catch {
    return file;
  }
}
