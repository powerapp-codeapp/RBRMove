/**
 * Zero-dependency browser utility to extract `word/document.xml` from a `.docx`
 * archive using native `DecompressionStream('deflate-raw')` and convert it into
 * clean, readable HTML for inline document preview in `PdfPreviewDrawer`.
 */

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getElementsByLocalName(root: Element | Document, localName: string): Element[] {
  const result: Element[] = [];
  const children = root.children;
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (child.localName === localName) {
      result.push(child);
    }
  }
  return result;
}

function findFirstByLocalName(root: Element | Document, localName: string): Element | null {
  const stack: Element[] = [];
  for (let i = root.children.length - 1; i >= 0; i--) {
    stack.push(root.children[i]);
  }
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (cur.localName === localName) return cur;
    for (let i = cur.children.length - 1; i >= 0; i--) {
      stack.push(cur.children[i]);
    }
  }
  return null;
}

function getAttr(el: Element | null, localAttrName: string): string {
  if (!el) return '';
  for (let i = 0; i < el.attributes.length; i++) {
    const attr = el.attributes[i];
    if (attr.localName === localAttrName || attr.name === localAttrName || attr.name.endsWith(`:${localAttrName}`)) {
      return attr.value;
    }
  }
  return '';
}

function isFlagEnabled(rPr: Element | null, propLocalName: string): boolean {
  if (!rPr) return false;
  const prop = getElementsByLocalName(rPr, propLocalName)[0];
  if (!prop) return false;
  const val = getAttr(prop, 'val').toLowerCase();
  return val !== '0' && val !== 'false' && val !== 'none';
}

async function decompressDeflateRaw(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Browser does not support DecompressionStream for DOCX preview.');
  }
  const copy = new Uint8Array(compressed.byteLength);
  copy.set(compressed);
  const ds = new DecompressionStream('deflate-raw');
  const stream = new Blob([copy.buffer]).stream().pipeThrough(ds);
  const ab = await new Response(stream).arrayBuffer();
  return new Uint8Array(ab);
}

async function extractZipEntryText(zipBytes: Uint8Array, targetEntryName: string): Promise<string | null> {
  const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
  const decoder = new TextDecoder('utf-8');

  // Locate End of Central Directory (PK\x05\x06 = 0x06054b50)
  let eocdOffset = -1;
  const minOffset = Math.max(0, zipBytes.length - 65557);
  for (let i = zipBytes.length - 22; i >= minOffset; i--) {
    if (
      zipBytes[i] === 0x50 &&
      zipBytes[i + 1] === 0x4b &&
      zipBytes[i + 2] === 0x05 &&
      zipBytes[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset !== -1) {
    const totalEntries = view.getUint16(eocdOffset + 10, true);
    let cdOffset = view.getUint32(eocdOffset + 16, true);

    for (let i = 0; i < totalEntries && cdOffset + 46 <= zipBytes.length; i++) {
      if (view.getUint32(cdOffset, true) !== 0x02014b50) break;
      const compressionMethod = view.getUint16(cdOffset + 10, true);
      const compressedSize = view.getUint32(cdOffset + 20, true);
      const fileNameLen = view.getUint16(cdOffset + 28, true);
      const extraLen = view.getUint16(cdOffset + 30, true);
      const commentLen = view.getUint16(cdOffset + 32, true);
      const localHeaderOffset = view.getUint32(cdOffset + 42, true);

      const entryName = decoder.decode(zipBytes.subarray(cdOffset + 46, cdOffset + 46 + fileNameLen));
      if (entryName.toLowerCase() === targetEntryName.toLowerCase()) {
        if (localHeaderOffset + 30 > zipBytes.length) return null;
        const lhFileNameLen = view.getUint16(localHeaderOffset + 26, true);
        const lhExtraLen = view.getUint16(localHeaderOffset + 28, true);
        const dataStart = localHeaderOffset + 30 + lhFileNameLen + lhExtraLen;
        const dataEnd = dataStart + compressedSize;
        if (dataEnd > zipBytes.length) return null;

        const entryBytes = zipBytes.subarray(dataStart, dataEnd);
        if (compressionMethod === 0) {
          return decoder.decode(entryBytes);
        }
        if (compressionMethod === 8) {
          const inflated = await decompressDeflateRaw(entryBytes);
          return decoder.decode(inflated);
        }
        return null;
      }

      cdOffset += 46 + fileNameLen + extraLen + commentLen;
    }
  }

  return null;
}

function renderRunElement(runEl: Element): string {
  const rPr = getElementsByLocalName(runEl, 'rPr')[0] || null;
  const isBold = isFlagEnabled(rPr, 'b');
  const isItalic = isFlagEnabled(rPr, 'i');
  const isUnderline = isFlagEnabled(rPr, 'u');

  let inner = '';
  for (let i = 0; i < runEl.children.length; i++) {
    const child = runEl.children[i];
    if (child.localName === 't' || child.localName === 'delText') {
      inner += escapeHtml(child.textContent || '');
    } else if (child.localName === 'br' || child.localName === 'cr') {
      inner += '<br />';
    } else if (child.localName === 'tab') {
      inner += '&nbsp;&nbsp;&nbsp;&nbsp;';
    }
  }

  if (!inner) return '';
  if (isUnderline) inner = `<u>${inner}</u>`;
  if (isItalic) inner = `<em>${inner}</em>`;
  if (isBold) inner = `<strong>${inner}</strong>`;
  return inner;
}

function renderParagraphElement(pEl: Element): { html: string; isListItem: boolean; indentLevel: number } {
  const pPr = getElementsByLocalName(pEl, 'pPr')[0] || null;
  const pStyleEl = pPr ? getElementsByLocalName(pPr, 'pStyle')[0] : null;
  const styleVal = getAttr(pStyleEl, 'val').toLowerCase();
  const numPr = pPr ? getElementsByLocalName(pPr, 'numPr')[0] : null;
  const jcEl = pPr ? getElementsByLocalName(pPr, 'jc')[0] : null;
  const alignVal = getAttr(jcEl, 'val').toLowerCase();

  let indentLevel = 0;
  if (numPr) {
    const ilvlEl = getElementsByLocalName(numPr, 'ilvl')[0];
    const parsedLevel = parseInt(getAttr(ilvlEl, 'val') || '0', 10);
    indentLevel = isNaN(parsedLevel) ? 0 : Math.max(0, parsedLevel);
  }

  let content = '';
  for (let i = 0; i < pEl.children.length; i++) {
    const child = pEl.children[i];
    if (child.localName === 'r') {
      content += renderRunElement(child);
    } else if (child.localName === 'hyperlink' || child.localName === 'smartTag' || child.localName === 'sdt') {
      const nestedRuns: Element[] = [];
      const stack: Element[] = [child];
      while (stack.length > 0) {
        const cur = stack.shift()!;
        if (cur.localName === 'r') {
          nestedRuns.push(cur);
        } else {
          for (let j = 0; j < cur.children.length; j++) {
            stack.push(cur.children[j]);
          }
        }
      }
      content += nestedRuns.map(renderRunElement).join('');
    }
  }

  if (!content.trim()) {
    return { html: '<p class="docx-empty">&nbsp;</p>', isListItem: false, indentLevel: 0 };
  }

  const alignAttr =
    alignVal === 'center' || alignVal === 'right' || alignVal === 'both'
      ? ` style="text-align:${alignVal === 'both' ? 'justify' : alignVal}"`
      : '';

  if (numPr) {
    return {
      html: `<li style="margin-left:${indentLevel * 18}px">${content}</li>`,
      isListItem: true,
      indentLevel,
    };
  }

  if (styleVal === 'title' || styleVal === 'heading1' || styleVal === 'heading 1') {
    return { html: `<h1${alignAttr}>${content}</h1>`, isListItem: false, indentLevel: 0 };
  }
  if (styleVal === 'subtitle' || styleVal === 'heading2' || styleVal === 'heading 2') {
    return { html: `<h2${alignAttr}>${content}</h2>`, isListItem: false, indentLevel: 0 };
  }
  if (styleVal === 'heading3' || styleVal === 'heading 3') {
    return { html: `<h3${alignAttr}>${content}</h3>`, isListItem: false, indentLevel: 0 };
  }
  if (styleVal.startsWith('heading') || styleVal.startsWith('toc')) {
    return { html: `<h4${alignAttr}>${content}</h4>`, isListItem: false, indentLevel: 0 };
  }

  return { html: `<p${alignAttr}>${content}</p>`, isListItem: false, indentLevel: 0 };
}

function renderTableElement(tblEl: Element): string {
  const rows = getElementsByLocalName(tblEl, 'tr');
  if (rows.length === 0) return '';

  const rowsHtml = rows
    .map((trEl, rowIdx) => {
      const cells = getElementsByLocalName(trEl, 'tc');
      const cellsHtml = cells
        .map((tcEl) => {
          const innerBlocks: string[] = [];
          for (let i = 0; i < tcEl.children.length; i++) {
            const child = tcEl.children[i];
            if (child.localName === 'p') {
              const rendered = renderParagraphElement(child);
              if (rendered.isListItem) {
                innerBlocks.push(`<ul>${rendered.html}</ul>`);
              } else if (!rendered.html.includes('docx-empty')) {
                innerBlocks.push(rendered.html);
              }
            } else if (child.localName === 'tbl') {
              innerBlocks.push(renderTableElement(child));
            }
          }
          const tag = rowIdx === 0 ? 'th' : 'td';
          return `<${tag}>${innerBlocks.join('') || '&nbsp;'}</${tag}>`;
        })
        .join('');
      return `<tr>${cellsHtml}</tr>`;
    })
    .join('');

  return `<div class="docx-table-wrap"><table><tbody>${rowsHtml}</tbody></table></div>`;
}

export async function convertDocxBlobToHtml(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const xmlText = await extractZipEntryText(bytes, 'word/document.xml');
  if (!xmlText) {
    throw new Error('Could not locate document body inside DOCX archive.');
  }

  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  const parseError = findFirstByLocalName(doc, 'parsererror');
  if (parseError) {
    throw new Error('Invalid XML inside DOCX document.');
  }

  const bodyEl = findFirstByLocalName(doc, 'body');
  if (!bodyEl) {
    throw new Error('Document body element missing in DOCX archive.');
  }

  const outputParts: string[] = [];
  let pendingListItems: string[] = [];

  const flushList = () => {
    if (pendingListItems.length > 0) {
      outputParts.push(`<ul>${pendingListItems.join('')}</ul>`);
      pendingListItems = [];
    }
  };

  for (let i = 0; i < bodyEl.children.length; i++) {
    const child = bodyEl.children[i];
    if (child.localName === 'p') {
      const rendered = renderParagraphElement(child);
      if (rendered.isListItem) {
        pendingListItems.push(rendered.html);
      } else {
        flushList();
        outputParts.push(rendered.html);
      }
    } else if (child.localName === 'tbl') {
      flushList();
      outputParts.push(renderTableElement(child));
    }
  }
  flushList();

  return outputParts.join('\n');
}

/**
 * Sniffs common document formats (.pdf, .docx, .doc, images) from file magic bytes
 * when Flow FileExtension is omitted or generic.
 */
export function sniffExtensionFromBytes(bytes: Uint8Array): string | null {
  if (bytes.length >= 4) {
    // %PDF
    if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) {
      return 'pdf';
    }
    // PK\x03\x04 (ZIP / DOCX / XLSX / PPTX)
    if (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) {
      return 'docx';
    }
    // PNG
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
      return 'png';
    }
    // JPEG
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      return 'jpg';
    }
  }
  if (bytes.length >= 8) {
    // OLE2 Compound Document (.doc)
    if (
      bytes[0] === 0xd0 &&
      bytes[1] === 0xcf &&
      bytes[2] === 0x11 &&
      bytes[3] === 0xe0 &&
      bytes[4] === 0xa1 &&
      bytes[5] === 0xb1 &&
      bytes[6] === 0x1a &&
      bytes[7] === 0xe1
    ) {
      return 'doc';
    }
  }
  return null;
}

function readOle2Stream(
  bytes: Uint8Array,
  targetNames: string[]
): Map<string, Uint8Array> {
  const results = new Map<string, Uint8Array>();
  if (bytes.length < 512) return results;

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const sectorShift = view.getUint16(30, true);
  const miniSectorShift = view.getUint16(32, true);
  const sectorSize = 1 << (sectorShift || 9);
  const miniSectorSize = 1 << (miniSectorShift || 6);
  const miniCutoff = view.getUint32(56, true) || 4096;
  const firstDirSector = view.getInt32(48, true);
  const firstMiniFatSector = view.getInt32(60, true);
  const difatFirstSector = view.getInt32(68, true);
  const difatSectorCount = view.getUint32(72, true);

  const sectorOffset = (secId: number) => 512 + secId * sectorSize;
  const maxSectors = Math.floor((bytes.length - 512) / sectorSize);

  // Collect FAT sector IDs from header (first 109 entries at offset 76) + DIFAT chain
  const fatSectorIds: number[] = [];
  for (let i = 0; i < 109; i++) {
    const sid = view.getInt32(76 + i * 4, true);
    if (sid >= 0 && sid < maxSectors) fatSectorIds.push(sid);
  }

  let curDifat = difatFirstSector;
  let difatGuard = 0;
  while (curDifat >= 0 && curDifat < maxSectors && difatGuard < difatSectorCount + 4) {
    difatGuard++;
    const off = sectorOffset(curDifat);
    const entriesPerSec = Math.floor(sectorSize / 4) - 1;
    for (let i = 0; i < entriesPerSec; i++) {
      const sid = view.getInt32(off + i * 4, true);
      if (sid >= 0 && sid < maxSectors) fatSectorIds.push(sid);
    }
    curDifat = view.getInt32(off + entriesPerSec * 4, true);
  }

  // Build FAT table
  const entriesPerFat = Math.floor(sectorSize / 4);
  const fat = new Int32Array(fatSectorIds.length * entriesPerFat);
  for (let i = 0; i < fatSectorIds.length; i++) {
    const off = sectorOffset(fatSectorIds[i]);
    for (let j = 0; j < entriesPerFat && off + j * 4 + 4 <= bytes.length; j++) {
      fat[i * entriesPerFat + j] = view.getInt32(off + j * 4, true);
    }
  }

  const readRegularChain = (startSector: number, expectedLen?: number): Uint8Array => {
    const chunks: Uint8Array[] = [];
    let cur = startSector;
    const seen = new Set<number>();
    while (cur >= 0 && cur < maxSectors && !seen.has(cur)) {
      seen.add(cur);
      const off = sectorOffset(cur);
      const end = Math.min(bytes.length, off + sectorSize);
      if (off < end) chunks.push(bytes.subarray(off, end));
      cur = cur < fat.length ? fat[cur] : -2;
    }
    const total = chunks.reduce((acc, c) => acc + c.length, 0);
    const out = new Uint8Array(expectedLen !== undefined ? Math.min(expectedLen, total) : total);
    let pos = 0;
    for (const c of chunks) {
      if (pos >= out.length) break;
      const take = Math.min(c.length, out.length - pos);
      out.set(c.subarray(0, take), pos);
      pos += take;
    }
    return out;
  };

  // Read Directory stream & locate Root Entry mini-stream + target streams
  const dirBytes = readRegularChain(firstDirSector);
  const dirView = new DataView(dirBytes.buffer, dirBytes.byteOffset, dirBytes.byteLength);
  const utf16Decoder = new TextDecoder('utf-16le');

  let rootStartSector = -2;
  let rootSize = 0;
  const targetsLower = new Set(targetNames.map((n) => n.toLowerCase()));

  const entries: Array<{ name: string; type: number; startSec: number; size: number }> = [];
  for (let off = 0; off + 128 <= dirBytes.length; off += 128) {
    const nameLen = dirView.getUint16(off + 64, true);
    const objType = dirBytes[off + 66];
    if (objType === 0 || nameLen < 2 || nameLen > 64) continue;
    const name = utf16Decoder.decode(dirBytes.subarray(off, off + nameLen - 2));
    const startSec = dirView.getInt32(off + 116, true);
    const size = dirView.getUint32(off + 120, true);
    if (objType === 5) {
      rootStartSector = startSec;
      rootSize = size;
    } else if (objType === 2 && targetsLower.has(name.toLowerCase())) {
      entries.push({ name, type: objType, startSec, size });
    }
  }

  let miniStreamCache: { stream: Uint8Array; fat: Int32Array } | null = null;

  const ensureMiniStream = (): { stream: Uint8Array; fat: Int32Array } => {
    if (miniStreamCache) return miniStreamCache;
    const stream = rootStartSector >= 0 ? readRegularChain(rootStartSector, rootSize) : new Uint8Array(0);
    const miniFatRaw = firstMiniFatSector >= 0 ? readRegularChain(firstMiniFatSector) : new Uint8Array(0);
    const mfView = new DataView(miniFatRaw.buffer, miniFatRaw.byteOffset, miniFatRaw.byteLength);
    const fat = new Int32Array(Math.floor(miniFatRaw.length / 4));
    for (let i = 0; i < fat.length; i++) {
      fat[i] = mfView.getInt32(i * 4, true);
    }
    miniStreamCache = { stream, fat };
    return miniStreamCache;
  };

  for (const entry of entries) {
    if (entry.size < miniCutoff && rootStartSector >= 0) {
      const { stream: mStream, fat: mFat } = ensureMiniStream();
      const out = new Uint8Array(entry.size);
      let cur = entry.startSec;
      let pos = 0;
      const seen = new Set<number>();
      while (cur >= 0 && pos < entry.size && !seen.has(cur)) {
        seen.add(cur);
        const off = cur * miniSectorSize;
        const take = Math.min(miniSectorSize, entry.size - pos, Math.max(0, mStream.length - off));
        if (take <= 0) break;
        out.set(mStream.subarray(off, off + take), pos);
        pos += take;
        cur = cur < mFat.length ? mFat[cur] : -2;
      }
      results.set(entry.name.toLowerCase(), out);
    } else {
      results.set(entry.name.toLowerCase(), readRegularChain(entry.startSec, entry.size));
    }
  }

  return results;
}

function formatPlainDocTextToHtml(rawText: string): string {
  const cleaned = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[\x00-\x06\x08\x0B\x0C\x0E-\x1F]/g, '')
    // Strip Word field codes like HYPERLINK / PAGEREF blocks cleanly if any remain
    .replace(/\x13[^\x14\x15]*\x14([^\x15]*)\x15/g, '$1')
    .replace(/[\x13\x14\x15]/g, '');

  const lines = cleaned.split('\n');
  const htmlParts: string[] = [];
  let tableRows: string[][] = [];

  const flushTable = () => {
    if (tableRows.length === 0) return;
    const rowsHtml = tableRows
      .map((cells, rIdx) => {
        const tag = rIdx === 0 ? 'th' : 'td';
        return `<tr>${cells.map((c) => `<${tag}>${escapeHtml(c.trim()) || '&nbsp;'}</${tag}>`).join('')}</tr>`;
      })
      .join('');
    htmlParts.push(`<div class="docx-table-wrap"><table><tbody>${rowsHtml}</tbody></table></div>`);
    tableRows = [];
  };

  for (const line of lines) {
    if (line.includes('\x07')) {
      const cells = line.split('\x07').filter((_, idx, arr) => idx < arr.length - 1 || _.trim().length > 0);
      if (cells.length > 0) {
        tableRows.push(cells);
        continue;
      }
    }
    flushTable();
    const trimmed = line.replace(/\x07/g, '').trim();
    if (!trimmed) {
      htmlParts.push('<p class="docx-empty">&nbsp;</p>');
    } else {
      htmlParts.push(`<p>${escapeHtml(trimmed)}</p>`);
    }
  }
  flushTable();

  return htmlParts.join('\n');
}

/**
 * Extracts readable HTML from legacy `.doc` files (OLE2 binary WordDocument,
 * HTML/XML saved with `.doc` extension, RTF saved with `.doc` extension, or zipped `.docx`).
 */
export async function convertDocBlobToHtml(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  // 1. Handle .docx accidentally named .doc
  if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) {
    return convertDocxBlobToHtml(blob);
  }

  // 2. Handle HTML / XML / MHTML saved with .doc extension
  const headText = new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(0, Math.min(512, bytes.length))).trimStart().toLowerCase();
  if (headText.startsWith('<!doctype html') || headText.startsWith('<html') || headText.startsWith('<div') || headText.startsWith('<?xml')) {
    const fullText = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    if (headText.startsWith('<?xml') && fullText.includes('<w:body')) {
      const xmlDoc = new DOMParser().parseFromString(fullText, 'application/xml');
      const bodyEl = findFirstByLocalName(xmlDoc, 'body');
      if (bodyEl) {
        return formatPlainDocTextToHtml(bodyEl.textContent || '');
      }
    }
    const htmlDoc = new DOMParser().parseFromString(fullText, 'text/html');
    return formatPlainDocTextToHtml(htmlDoc.body?.innerText || htmlDoc.body?.textContent || fullText);
  }

  // 3. Handle RTF saved with .doc extension
  if (headText.startsWith('{\\rtf')) {
    const rtf = new TextDecoder('windows-1252', { fatal: false }).decode(bytes);
    const plain = rtf
      .replace(/\\par[d]?\b/gi, '\n')
      .replace(/\\tab\b/gi, '    ')
      .replace(/\\'([0-9a-f]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
      .replace(/\\[a-z]+-?\d*\s?/gi, '')
      .replace(/[{}]/g, '');
    return formatPlainDocTextToHtml(plain);
  }

  // 4. Parse genuine OLE2 Compound Binary .doc (WordDocument + 0Table/1Table FIB CLX Piece Table)
  if (
    bytes.length >= 512 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0
  ) {
    const streams = readOle2Stream(bytes, ['WordDocument', '1Table', '0Table']);
    const wordDoc = streams.get('worddocument');
    if (wordDoc && wordDoc.length >= 0x1b0) {
      const wView = new DataView(wordDoc.buffer, wordDoc.byteOffset, wordDoc.byteLength);
      const flags = wView.getUint16(0x0a, true);
      const use1Table = (flags & 0x0200) !== 0;
      const tableStream = streams.get(use1Table ? '1table' : '0table') || streams.get('1table') || streams.get('0table');
      const ccpText = wView.getUint32(0x4c, true);
      const fcClx = wView.getUint32(0x1a2, true);
      const lcbClx = wView.getUint32(0x1a6, true);

      if (tableStream && lcbClx > 0 && fcClx + lcbClx <= tableStream.length) {
        let pos = fcClx;
        const endClx = fcClx + lcbClx;
        const tView = new DataView(tableStream.buffer, tableStream.byteOffset, tableStream.byteLength);

        // Skip Prc blocks (clxt === 0x01) until Pcdt (clxt === 0x02)
        while (pos < endClx && tableStream[pos] === 0x01) {
          if (pos + 3 > endClx) break;
          const cbGrpprl = tView.getUint16(pos + 1, true);
          pos += 3 + cbGrpprl;
        }

        if (pos + 5 <= endClx && tableStream[pos] === 0x02) {
          const lcb = tView.getUint32(pos + 1, true);
          const pcdtStart = pos + 5;
          const nPieces = Math.floor((lcb - 4) / 12);
          if (nPieces > 0 && pcdtStart + 4 + nPieces * 12 <= endClx) {
            const utf16 = new TextDecoder('utf-16le', { fatal: false });
            const cp1252 = new TextDecoder('windows-1252', { fatal: false });
            let extracted = '';

            for (let p = 0; p < nPieces; p++) {
              const cpStart = tView.getUint32(pcdtStart + p * 4, true);
              const cpEnd = tView.getUint32(pcdtStart + (p + 1) * 4, true);
              if (ccpText > 0 && cpStart >= ccpText) break;
              const effectiveCpEnd = ccpText > 0 ? Math.min(cpEnd, ccpText) : cpEnd;
              const charCount = Math.max(0, effectiveCpEnd - cpStart);
              if (charCount === 0) continue;

              const pcdOffset = pcdtStart + (nPieces + 1) * 4 + p * 8;
              const fcRaw = tView.getUint32(pcdOffset + 2, true);
              const isCompressed = (fcRaw & 0x40000000) !== 0;

              if (isCompressed) {
                const byteOff = (fcRaw & 0x3fffffff) >>> 1;
                const byteEnd = Math.min(wordDoc.length, byteOff + charCount);
                if (byteOff < byteEnd) {
                  extracted += cp1252.decode(wordDoc.subarray(byteOff, byteEnd));
                }
              } else {
                const byteOff = fcRaw & 0x3fffffff;
                const byteEnd = Math.min(wordDoc.length, byteOff + charCount * 2);
                if (byteOff < byteEnd) {
                  extracted += utf16.decode(wordDoc.subarray(byteOff, byteEnd));
                }
              }
            }

            if (extracted.trim().length > 0) {
              return formatPlainDocTextToHtml(extracted);
            }
          }
        }
      }

      // Simple non-complex fallback inside WordDocument stream
      const fcMin = wView.getUint32(0x18, true);
      if (fcMin > 0 && ccpText > 0 && fcMin + ccpText <= wordDoc.length) {
        const rawFallback = new TextDecoder('windows-1252', { fatal: false }).decode(
          wordDoc.subarray(fcMin, Math.min(wordDoc.length, fcMin + ccpText))
        );
        if (rawFallback.trim().length > 0) {
          return formatPlainDocTextToHtml(rawFallback);
        }
      }
    }
  }

  throw new Error('Unable to extract inline preview text from legacy .doc file.');
}
