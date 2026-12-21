import { createRequire } from 'node:module';
import { dirname, extname, join, sep } from 'node:path';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

export const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;
const MAX_PDF_PAGES = 100;
const MAX_TEXT_CHARACTERS = 200_000;
const pdfAssets = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));

export class DocumentInputError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

function readTxt(bytes: Buffer) {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new DocumentInputError('TXT files must contain valid UTF-8 text.');
  }
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(text)) {
    throw new DocumentInputError('The TXT file contains binary or unsupported control characters.');
  }
  return text;
}

async function readPdf(bytes: Buffer) {
  if (bytes.subarray(0, 5).toString('ascii') !== '%PDF-') {
    throw new DocumentInputError('The uploaded file is not a valid PDF.');
  }

  const task = getDocument({
    data: new Uint8Array(bytes),
    isEvalSupported: false,
    stopAtErrors: true,
    disableFontFace: true,
    useSystemFonts: false,
    standardFontDataUrl: join(pdfAssets, 'standard_fonts') + sep,
    cMapUrl: join(pdfAssets, 'cmaps') + sep,
    cMapPacked: true,
  });

  try {
    const pdf = await task.promise;
    if (await pdf.getPermissions() !== null) {
      throw new DocumentInputError('Encrypted PDFs are unsupported. Upload an unlocked PDF.');
    }
    if (pdf.numPages > MAX_PDF_PAGES) {
      throw new DocumentInputError(`PDFs may contain up to ${MAX_PDF_PAGES} pages.`);
    }

    const pages: string[] = [];
    let characters = 0;
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const text = content.items.map((item) => 'str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : '').join('').trim();
      page.cleanup();
      characters += text.length;
      if (characters > MAX_TEXT_CHARACTERS) {
        throw new DocumentInputError('The extracted document text exceeds 200,000 characters.');
      }
      pages.push(text);
    }
    return pages.join('\n\n');
  } catch (error) {
    if (error instanceof DocumentInputError) throw error;
    if (error instanceof Error && error.name === 'PasswordException') {
      throw new DocumentInputError('Password-protected PDFs are unsupported. Upload an unlocked PDF.');
    }
    throw new DocumentInputError('The PDF is damaged or cannot be read. Upload a valid text-based PDF.');
  } finally {
    await task.destroy().catch(() => undefined);
  }
}

export async function parseDocument(file: Express.Multer.File) {
  const fileName = file.originalname;
  const extension = extname(fileName).toLowerCase();
  const mimeType = extension === '.txt' ? 'text/plain' : extension === '.pdf' ? 'application/pdf' : null;

  if (!mimeType || ![mimeType, 'application/octet-stream'].includes(file.mimetype)) {
    throw new DocumentInputError('Upload a TXT or text-based PDF file.', 415);
  }
  if (!fileName.trim() || fileName.length > 255 || /[\x00-\x1F\x7F]/.test(fileName)) {
    throw new DocumentInputError('The file name is invalid.');
  }
  if (file.buffer.length > MAX_DOCUMENT_BYTES) {
    throw new DocumentInputError('The file exceeds the 5 MB upload limit.', 413);
  }
  if (file.buffer.length === 0) throw new DocumentInputError('The file is empty.');

  const text = mimeType === 'text/plain' ? readTxt(file.buffer) : await readPdf(file.buffer);
  const extractedText = text.trim();
  if (!extractedText) {
    throw new DocumentInputError(mimeType === 'application/pdf'
      ? 'The PDF contains no extractable text. Upload a text-based PDF or TXT file.'
      : 'The TXT file contains no usable text.');
  }
  if (extractedText.length > MAX_TEXT_CHARACTERS) {
    throw new DocumentInputError('The extracted document text exceeds 200,000 characters.');
  }

  return { fileName, mimeType, extractedText, fileContent: new Uint8Array(file.buffer) };
}
