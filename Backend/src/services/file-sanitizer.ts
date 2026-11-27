import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import heicConvert from "heic-convert";
import JSZip from "jszip";
import { PDFDict, PDFDocument, PDFName, PDFRef } from "pdf-lib";
import sharp from "sharp";
import { HttpError } from "../errors.js";

/**
 * Limpieza de metadatos de las evidencias de denuncias anónimas. Una foto guarda la ubicación GPS, la fecha y el
 * modelo del teléfono; un documento, el nombre de su autor y de quienes lo editaron. Cualquiera de esos datos puede
 * revelar quién denunció, así que se eliminan antes de guardar el archivo.
 *
 * Si un archivo no se puede limpiar, se rechaza: nunca se guarda el original de una denuncia anónima.
 * No elimina lo que se ve en el contenido (una cara en una foto, una firma o un nombre escrito en el documento).
 */

const run = promisify(execFile);

export interface CleanFile {
  body: Buffer;
  mime: string;
  /** Extensión final (las fotos HEIC de iPhone se convierten a JPG). */
  ext: string;
}

const failed = (what: string) =>
  new HttpError(
    422,
    `No pudimos quitar los datos ocultos de este ${what}, así que no lo guardamos para proteger tu anonimato. ` +
      "Prueba exportándolo de nuevo o enviándolo en otro formato (por ejemplo, una captura de pantalla).",
    "metadata_strip_failed",
  );

export async function stripMetadata(ext: string, mime: string, body: Buffer): Promise<CleanFile> {
  switch (ext) {
    case "jpg":
    case "jpeg":
    case "png":
    case "webp":
      return { body: await cleanImage(body, ext).catch(() => Promise.reject(failed("archivo de imagen"))), mime, ext };
    case "heic":
    case "heif":
      return { body: await cleanHeic(body).catch(() => Promise.reject(failed("archivo de imagen"))), mime: "image/jpeg", ext: "jpg" };
    case "mp4":
    case "mov":
    case "m4a":
    case "mp3":
    case "ogg":
      return { body: await cleanMedia(body, ext).catch(() => Promise.reject(failed("archivo de audio o video"))), mime, ext };
    case "pdf":
      return { body: await cleanPdf(body).catch(() => Promise.reject(failed("PDF"))), mime, ext };
    case "docx":
    case "xlsx":
    case "pptx":
      return { body: await cleanOffice(body).catch(() => Promise.reject(failed("documento"))), mime, ext };
    default:
      // Un formato nuevo sin limpieza definida no se acepta en denuncias anónimas.
      throw failed("archivo");
  }
}

/* ---------- Imágenes: se vuelven a codificar sin EXIF, XMP, IPTC ni perfiles con datos del equipo */

async function cleanImage(body: Buffer, ext: string): Promise<Buffer> {
  // rotate() aplica la orientación del EXIF antes de borrarlo, para que la foto no quede girada.
  const img = sharp(body, { failOn: "error", limitInputPixels: 100_000_000 }).rotate();
  if (ext === "png") return img.png().toBuffer();
  if (ext === "webp") return img.webp({ quality: 90 }).toBuffer();
  return img.jpeg({ quality: 92, mozjpeg: true }).toBuffer();
}

async function cleanHeic(body: Buffer): Promise<Buffer> {
  // HEIC (iPhone) → JPG: así la ven todos los equipos y se puede limpiar igual que cualquier foto.
  const jpeg = Buffer.from(await heicConvert({ buffer: body, format: "JPEG", quality: 0.92 }));
  return cleanImage(jpeg, "jpg");
}

/* ---------- Audio y video: ffmpeg copia las pistas sin recodificar y descarta todos los metadatos */

async function cleanMedia(body: Buffer, ext: string): Promise<Buffer> {
  const dir = await mkdtemp(join(tmpdir(), "evidencia-"));
  const input = join(dir, `entrada.${ext}`);
  const output = join(dir, `salida.${ext}`);
  try {
    await writeFile(input, body);
    await run(
      "ffmpeg",
      [
        "-hide_banner", "-loglevel", "error", "-nostdin",
        "-i", input,
        // Solo imagen y sonido: las pistas de datos (en el iPhone, la ubicación por cuadro) se descartan.
        "-map", "0:v?", "-map", "0:a?",
        "-map_metadata", "-1", "-map_chapters", "-1",
        "-c", "copy",
        "-fflags", "+bitexact", "-flags:v", "+bitexact", "-flags:a", "+bitexact",
        output,
      ],
      { timeout: 60_000, maxBuffer: 1024 * 1024 },
    );
    return await readFile(output);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/* ---------- PDF: sin diccionario de información (autor, programa, fechas) ni XMP */

async function cleanPdf(body: Buffer): Promise<Buffer> {
  // Un PDF protegido con contraseña no se puede revisar: se rechaza.
  const pdf = await PDFDocument.load(body, { updateMetadata: false });
  const ctx = pdf.context;

  const info = ctx.trailerInfo.Info;
  if (info instanceof PDFRef) ctx.delete(info);
  ctx.trailerInfo.Info = undefined;
  ctx.trailerInfo.ID = undefined;

  // Metadatos XMP y datos privados de la aplicación en cualquier objeto (catálogo, páginas, imágenes).
  for (const [, obj] of ctx.enumerateIndirectObjects()) {
    const dict = obj instanceof PDFDict ? obj : (obj as { dict?: unknown }).dict;
    if (!(dict instanceof PDFDict)) continue;
    for (const key of ["Metadata", "PieceInfo"]) {
      const value = dict.get(PDFName.of(key));
      if (value instanceof PDFRef) ctx.delete(value);
      dict.delete(PDFName.of(key));
    }
  }
  // Se reescribe el archivo completo: no quedan revisiones anteriores con los datos originales.
  return Buffer.from(await pdf.save({ useObjectStreams: false }));
}

/* ---------- Word, Excel y PowerPoint: sin propiedades del documento ni autores de cambios y comentarios */

const MAX_OFFICE_UNCOMPRESSED = 80 * 1024 * 1024;
const EMPTY_CORE = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"></cp:coreProperties>`;
const EMPTY_APP = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"></Properties>`;
const EMPTY_CUSTOM = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/custom-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"></Properties>`;

/** Atributos con nombres o identificadores de personas (comentarios, control de cambios, coautoría). */
const PERSON_ATTRS = /\b((?:\w+:)?(?:author|initials|displayName|userId|providerId|lastModifiedBy|creator))="[^"]*"/g;
/** Elementos con nombres de personas (autores de comentarios en Excel y PowerPoint). */
const PERSON_ELEMENTS = /<((?:[\w]+:)?(?:author|name))>[^<]*<\/\1>/g;

async function cleanOffice(body: Buffer): Promise<Buffer> {
  const zip = await JSZip.loadAsync(body);
  // Protección contra archivos comprimidos que se expanden a tamaños enormes.
  let total = 0;
  zip.forEach((_path, f) => {
    total += (f as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0;
  });
  if (total > MAX_OFFICE_UNCOMPRESSED) throw new Error("documento demasiado grande al descomprimir");

  const files = Object.values(zip.files).filter((f) => !f.dir);
  for (const f of files) {
    const path = f.name.toLowerCase();
    if (path === "docprops/core.xml") zip.file(f.name, EMPTY_CORE);
    else if (path === "docprops/app.xml") zip.file(f.name, EMPTY_APP);
    else if (path === "docprops/custom.xml") zip.file(f.name, EMPTY_CUSTOM);
    else if (/^docprops\/thumbnail\./.test(path)) zip.remove(f.name);
    else if (path.endsWith(".xml")) {
      const xml = await f.async("string");
      let cleaned = xml.replace(PERSON_ATTRS, '$1=""');
      // Listas de autores (comentarios, coautoría): ahí también «name» es el nombre de una persona.
      if (/(comment|people|person|author)/.test(path)) {
        cleaned = cleaned.replace(/\bname="[^"]*"/g, 'name="Anónimo"').replace(PERSON_ELEMENTS, "<$1>Anónimo</$1>");
      }
      if (cleaned !== xml) zip.file(f.name, cleaned);
    } else if (/\/media\/[^/]+\.(jpe?g|png|webp)$/.test(path)) {
      // Fotos pegadas dentro del documento: también traen su EXIF.
      const ext = path.split(".").pop()!;
      zip.file(f.name, await cleanImage(await f.async("nodebuffer"), ext === "jpeg" ? "jpg" : ext));
    }
  }
  // Fecha fija en las entradas del ZIP: no revela cuándo se editó el documento.
  const fixed = new Date("2000-01-01T00:00:00Z");
  zip.forEach((_path, f) => {
    f.date = fixed;
  });
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}
