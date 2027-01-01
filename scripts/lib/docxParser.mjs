import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import JSZip from 'jszip';
import { XMLParser } from 'fast-xml-parser';

/**
 * Normalize whitespace without erasing meaningful punctuation or source words.
 */
export function normalizeText(text) {
  return String(text ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t\r\n]+/g, ' ')
    .trim();
}

/**
 * Normalize URL consistently without altering identity.
 */
export function normalizeUrl(url) {
  return String(url ?? '').trim();
}

function getAttr(node, name) {
  if (!node || !node[':@']) return undefined;
  return node[':@'][name] ?? node[':@'][`@_${name}`];
}

function childElements(node, tagName) {
  if (!node) return [];
  const key = Object.keys(node).find((k) => k !== ':@' && k !== '#text');
  if (!key) return [];
  const arr = Array.isArray(node[key]) ? node[key] : [];
  if (!tagName) return arr;
  return arr.filter((child) => Object.prototype.hasOwnProperty.call(child, tagName));
}

function elementTag(node) {
  return Object.keys(node ?? {}).find((k) => k !== ':@' && k !== '#text');
}

function extractTextFromRunChildren(children) {
  let out = '';
  for (const child of children) {
    const tag = elementTag(child);
    if (!tag) continue;
    if (tag === 'w:t') {
      const inner = child['w:t'] ?? [];
      for (const piece of inner) {
        if (piece['#text'] !== undefined) {
          out += String(piece['#text']);
        }
      }
    } else if (tag === 'w:tab') {
      out += ' ';
    } else if (tag === 'w:br' || tag === 'w:cr') {
      out += '\n';
    } else {
      const nested = childElements(child);
      if (nested.length > 0) {
        out += extractTextFromRunChildren(nested);
      }
    }
  }
  return out;
}

function extractParagraph(pNode, relsMap) {
  const children = pNode['w:p'] ?? [];
  let style = 'Normal';
  let isList = false;
  let textRaw = '';
  const links = [];

  for (const child of children) {
    const tag = elementTag(child);
    if (!tag) continue;

    if (tag === 'w:pPr') {
      const pPrChildren = child['w:pPr'] ?? [];
      for (const prop of pPrChildren) {
        const pTag = elementTag(prop);
        if (pTag === 'w:pStyle') {
          style = getAttr(prop, '@_w:val') ?? getAttr(prop, 'w:val') ?? style;
        } else if (pTag === 'w:numPr') {
          isList = true;
        }
      }
    } else if (tag === 'w:r') {
      textRaw += extractTextFromRunChildren(child['w:r'] ?? []);
    } else if (tag === 'w:hyperlink') {
      const rId = getAttr(child, '@_r:id') ?? getAttr(child, 'r:id');
      const url = rId ? relsMap.get(rId) ?? '' : '';
      let linkTextRaw = '';
      for (const hChild of child['w:hyperlink'] ?? []) {
        const hTag = elementTag(hChild);
        if (hTag === 'w:r') {
          linkTextRaw += extractTextFromRunChildren(hChild['w:r'] ?? []);
        } else if (hTag) {
          linkTextRaw += extractTextFromRunChildren(childElements(hChild));
        }
      }
      textRaw += linkTextRaw;
      const anchorText = normalizeText(linkTextRaw);
      const cleanUrl = normalizeUrl(url);
      if (cleanUrl) {
        links.push({
          anchorText,
          url: cleanUrl,
          normalizedUrl: cleanUrl
        });
      }
    } else if (tag === 'w:sdt' || tag === 'w:smartTag' || tag === 'w:ins') {
      textRaw += extractTextFromRunChildren(childElements(child));
    }
  }

  return {
    style,
    isList,
    text: normalizeText(textRaw),
    links
  };
}

/**
 * Parse Plan, 2027.docx directly from OpenXML into exact ordered blocks and hyperlinks.
 */
export async function parsePlanDocx(docxPath) {
  const fileBuffer = readFileSync(docxPath);
  const sha256 = createHash('sha256').update(fileBuffer).digest('hex');

  const zip = await JSZip.loadAsync(fileBuffer);
  const docXmlFile = zip.file('word/document.xml');
  const relsXmlFile = zip.file('word/_rels/document.xml.rels');

  if (!docXmlFile || !relsXmlFile) {
    throw new Error(`Missing word/document.xml or word/_rels/document.xml.rels in ${docxPath}`);
  }

  const docXml = await docXmlFile.async('string');
  const relsXml = await relsXmlFile.async('string');

  const relParser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    trimValues: false
  });
  const relParsed = relParser.parse(relsXml);
  const relListRaw = relParsed?.Relationships?.Relationship ?? [];
  const relList = Array.isArray(relListRaw) ? relListRaw : [relListRaw];

  const relsMap = new Map();
  for (const rel of relList) {
    if (rel?.['@_Id'] && rel?.['@_Target']) {
      relsMap.set(String(rel['@_Id']), String(rel['@_Target']));
    }
  }

  const orderedParser = new XMLParser({
    preserveOrder: true,
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    trimValues: false,
    parseTagValue: false
  });
  const docTree = orderedParser.parse(docXml);
  const documentNode = docTree.find((n) => Object.prototype.hasOwnProperty.call(n, 'w:document'));
  const bodyNode = (documentNode?.['w:document'] ?? []).find((n) =>
    Object.prototype.hasOwnProperty.call(n, 'w:body')
  );
  const bodyChildren = bodyNode?.['w:body'] ?? [];

  const blocks = [];
  const orderedHyperlinks = [];
  let blockIndex = 0;

  for (const child of bodyChildren) {
    const tag = elementTag(child);
    if (tag === 'w:p') {
      const parsed = extractParagraph(child, relsMap);
      if (!parsed.text && parsed.links.length === 0) {
        continue;
      }
      parsed.links.forEach((lnk, linkIndex) => {
        orderedHyperlinks.push({
          blockIndex,
          rowIndex: -1,
          colIndex: -1,
          linkIndex,
          anchorText: lnk.anchorText,
          normalizedUrl: lnk.normalizedUrl
        });
      });
      blocks.push({
        blockId: `B${String(blockIndex).padStart(3, '0')}`,
        blockIndex,
        type: 'paragraph',
        style: parsed.style,
        isList: parsed.isList,
        text: parsed.text,
        links: parsed.links
      });
      blockIndex += 1;
    } else if (tag === 'w:tbl') {
      const trNodes = (child['w:tbl'] ?? []).filter((n) =>
        Object.prototype.hasOwnProperty.call(n, 'w:tr')
      );
      const rows = trNodes.map((trNode, rowIndex) => {
        const tcNodes = (trNode['w:tr'] ?? []).filter((n) =>
          Object.prototype.hasOwnProperty.call(n, 'w:tc')
        );
        return tcNodes.map((tcNode, colIndex) => {
          const pNodes = (tcNode['w:tc'] ?? []).filter((n) =>
            Object.prototype.hasOwnProperty.call(n, 'w:p')
          );
          const cellParagraphs = pNodes.map((p) => extractParagraph(p, relsMap));
          const cellText = normalizeText(
            cellParagraphs
              .map((p) => p.text)
              .filter(Boolean)
              .join(' ')
          );
          const cellLinks = cellParagraphs.flatMap((p) => p.links);
          cellLinks.forEach((lnk, linkIndex) => {
            orderedHyperlinks.push({
              blockIndex,
              rowIndex,
              colIndex,
              linkIndex,
              anchorText: lnk.anchorText,
              normalizedUrl: lnk.normalizedUrl
            });
          });
          return {
            text: cellText,
            links: cellLinks
          };
        });
      });
      blocks.push({
        blockId: `B${String(blockIndex).padStart(3, '0')}`,
        blockIndex,
        type: 'table',
        rows
      });
      blockIndex += 1;
    }
  }

  return {
    sourceFile: 'Plan, 2027.docx',
    sha256,
    blockCount: blocks.length,
    hyperlinkCount: orderedHyperlinks.length,
    blocks,
    orderedHyperlinks
  };
}
