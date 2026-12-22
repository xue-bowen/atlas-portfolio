import { EtfHoldingsRequestError } from "./etfHoldingsShared.ts";

const EOCD_SIG = 0x06054b50;
const CEN_SIG = 0x02014b50;
const LOC_SIG = 0x04034b50;

function u16(view: DataView, offset: number): number {
  return view.getUint16(offset, true);
}

function u32(view: DataView, offset: number): number {
  return view.getUint32(offset, true);
}

function findEocd(bytes: Uint8Array): number {
  const start = Math.max(0, bytes.length - 22 - 65_535);
  for (let offset = bytes.length - 22; offset >= start; offset -= 1) {
    if (u32(new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), offset) === EOCD_SIG) {
      return offset;
    }
  }
  throw new EtfHoldingsRequestError(502, "SPDR holdings workbook is not a valid ZIP file.");
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function unzipXlsxEntries(bytes: Uint8Array, wanted: readonly string[]): Promise<Map<string, string>> {
  if (bytes.length < 22 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    throw new EtfHoldingsRequestError(502, "SPDR holdings download was not an XLSX workbook.");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocd = findEocd(bytes);
  const entries = u16(view, eocd + 10);
  let offset = u32(view, eocd + 16);
  const decoder = new TextDecoder();
  const files = new Map<string, string>();
  const need = new Set(wanted);
  for (let index = 0; index < entries; index += 1) {
    if (u32(view, offset) !== CEN_SIG) {
      throw new EtfHoldingsRequestError(502, "SPDR holdings workbook directory is invalid.");
    }
    const method = u16(view, offset + 10);
    const compressed = u32(view, offset + 20);
    const nameLen = u16(view, offset + 28);
    const extraLen = u16(view, offset + 30);
    const commentLen = u16(view, offset + 32);
    const localOffset = u32(view, offset + 42);
    const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLen));
    offset += 46 + nameLen + extraLen + commentLen;
    if (!need.has(name)) continue;
    if (u32(view, localOffset) !== LOC_SIG) {
      throw new EtfHoldingsRequestError(502, "SPDR holdings workbook entry is invalid.");
    }
    const localNameLen = u16(view, localOffset + 26);
    const localExtraLen = u16(view, localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const payload = bytes.subarray(dataStart, dataStart + compressed);
    const raw = method === 0 ? payload : method === 8 ? await inflateRaw(payload) : null;
    if (!raw) {
      throw new EtfHoldingsRequestError(502, "SPDR holdings workbook uses an unsupported compression method.");
    }
    files.set(name, decoder.decode(raw));
  }
  return files;
}

function decodeXml(text: string): string {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

export function parseSharedStrings(xml: string): string[] {
  const strings: string[] = [];
  const items = xml.matchAll(/<(?:[\w.-]+:)?si\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?si>/gi);
  for (const item of items) {
    const texts = [...(item[1] ?? "").matchAll(/<(?:[\w.-]+:)?t\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?t>/gi)]
      .map((match) => decodeXml(match[1] ?? ""));
    strings.push(texts.join(""));
  }
  return strings;
}

function columnIndex(cellRef: string): number {
  const letters = /^[A-Z]+/i.exec(cellRef)?.[0]?.toUpperCase() ?? "";
  let index = 0;
  for (const letter of letters) index = index * 26 + (letter.charCodeAt(0) - 64);
  return index - 1;
}

export function parseSheetRows(xml: string, sharedStrings: readonly string[]): string[][] {
  const rows: string[][] = [];
  const rowMatches = xml.matchAll(/<(?:[\w.-]+:)?row\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?row>/gi);
  for (const rowMatch of rowMatches) {
    const cells: string[] = [];
    const cellMatches = (rowMatch[1] ?? "").matchAll(/<(?:[\w.-]+:)?c\b([^>]*)>([\s\S]*?)<\/(?:[\w.-]+:)?c>/gi);
    for (const cellMatch of cellMatches) {
      const attrs = cellMatch[1] ?? "";
      const body = cellMatch[2] ?? "";
      const ref = /\br="([A-Z]+[0-9]+)"/i.exec(attrs)?.[1] ?? "";
      const type = /\bt="([^"]+)"/i.exec(attrs)?.[1] ?? "";
      const index = ref ? columnIndex(ref) : cells.length;
      let value: string;
      if (type === "inlineStr") {
        value = [...body.matchAll(/<(?:[\w.-]+:)?t\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?t>/gi)]
          .map((match) => decodeXml(match[1] ?? ""))
          .join("");
      } else {
        const raw = /<(?:[\w.-]+:)?v\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?v>/i.exec(body)?.[1] ?? "";
        value = type === "s" ? (sharedStrings[Number(raw)] ?? "") : decodeXml(raw);
      }
      while (cells.length < index) cells.push("");
      cells[index] = value;
    }
    rows.push(cells);
  }
  return rows;
}

export async function readXlsxSheetRows(bytes: Uint8Array): Promise<string[][]> {
  const files = await unzipXlsxEntries(bytes, ["xl/sharedStrings.xml", "xl/worksheets/sheet1.xml"]);
  const sheet = files.get("xl/worksheets/sheet1.xml");
  if (!sheet) {
    throw new EtfHoldingsRequestError(502, "SPDR holdings workbook is missing the first sheet.");
  }
  const shared = files.get("xl/sharedStrings.xml");
  return parseSheetRows(sheet, shared ? parseSharedStrings(shared) : []);
}
