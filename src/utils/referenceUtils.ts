export interface FrameworkReferenceItem {
  no?: number;
  framework_name: string;
  violated_section_clause?: string;
  reason?: string;
  references?: {
    page_number?: string;
    file_link?: string;
    filename?: string;
    file_id?: string;
  };
}

function normalizeRawReferenceEntries(rawList: any[]): FrameworkReferenceItem[] {
  const normalized: FrameworkReferenceItem[] = [];
  let seq = 1;

  for (const entry of rawList) {
    if (!entry || typeof entry !== 'object') continue;

    // Nested AI schema: { framework, framework_acronym, classification, violations: [...] }
    if (Array.isArray(entry.violations) || (entry.framework && !entry.framework_name)) {
      const frameworkTitle = String(
        entry.framework || entry.framework_name || entry.framework_acronym || ''
      ).trim();
      const violations = Array.isArray(entry.violations) ? entry.violations : [];

      if (violations.length > 0) {
        for (const v of violations) {
          if (!v || typeof v !== 'object') continue;
          const firstLoc = Array.isArray(v.source_locations) ? v.source_locations[0] : undefined;
          const sourceFile = String(
            v.source_file || firstLoc?.source_file || entry.source_file || ''
          ).trim();
          const locator = String(
            v.locator ||
              firstLoc?.locator ||
              (firstLoc?.page_start ? `Page ${firstLoc.page_start}` : '') ||
              ''
          ).trim();
          const blockId =
            (Array.isArray(firstLoc?.source_block_ids) ? firstLoc.source_block_ids[0] : undefined) ||
            v.file_id;

          normalized.push({
            no: seq++,
            framework_name: frameworkTitle || sourceFile || 'Reference Document',
            violated_section_clause: String(
              v.violated_section || v.violated_section_clause || entry.classification || ''
            ).trim(),
            reason: String(v.reason || entry.reason || entry.classification || '').trim(),
            references: {
              filename: sourceFile || frameworkTitle || undefined,
              page_number: locator || undefined,
              file_link: v.file_link || entry.file_link || undefined,
              file_id: blockId ? String(blockId) : undefined,
            },
          });
        }
      } else if (frameworkTitle) {
        normalized.push({
          no: seq++,
          framework_name: frameworkTitle,
          violated_section_clause: String(
            entry.violated_section_clause || entry.violated_section || entry.classification || ''
          ).trim(),
          reason: String(entry.reason || '').trim(),
          references: {
            filename: String(entry.source_file || frameworkTitle).trim(),
            file_link: entry.file_link || undefined,
          },
        });
      }
      continue;
    }

    // Legacy / flat FrameworkReferenceItem shape
    const flatName = String(entry.framework_name || entry.framework || '').trim();
    if (!flatName && !entry.violated_section_clause && !entry.reason && !entry.source_file) {
      continue;
    }
    normalized.push({
      no: entry.no ?? seq,
      framework_name: flatName || String(entry.source_file || 'Reference Document').trim(),
      violated_section_clause: entry.violated_section_clause
        ? String(entry.violated_section_clause).trim()
        : entry.violated_section
          ? String(entry.violated_section).trim()
          : undefined,
      reason: entry.reason ? String(entry.reason).trim() : undefined,
      references:
        entry.references ||
        (entry.source_file ? { filename: String(entry.source_file).trim() } : undefined),
    });
    seq++;
  }

  return normalized;
}

/**
 * Parses raw `nonComplianceReferences` (JSON string, array/object, nested violations schema,
 * or semicolon/newline delimited plain text) into normalized reference items.
 */
export function parseReferenceItems(value?: string | FrameworkReferenceItem[] | any): FrameworkReferenceItem[] {
  if (!value) return [];
  if (Array.isArray(value)) return normalizeRawReferenceEntries(value);
  if (typeof value === 'object') return normalizeRawReferenceEntries([value]);

  const strVal = String(value).trim();
  const lowerVal = strVal.toLowerCase();
  if (
    !strVal ||
    strVal === '[]' ||
    strVal === '{}' ||
    lowerVal === 'null' ||
    lowerVal === 'undefined' ||
    lowerVal === 'none' ||
    lowerVal === 'n/a' ||
    lowerVal === 'na' ||
    lowerVal === '-'
  ) {
    return [];
  }

  try {
    const parsed = JSON.parse(strVal);
    if (Array.isArray(parsed)) return normalizeRawReferenceEntries(parsed);
    if (parsed && typeof parsed === 'object') return normalizeRawReferenceEntries([parsed]);
    return [];
  } catch {
    // Fallback parser for semicolon/newline delimited text
    const lines = strVal.split(/\n|;/).map((s) => s.trim()).filter(Boolean);
    return lines.map((line, idx) => {
      const parts = line.split(':');
      if (parts.length >= 3) {
        return {
          no: idx + 1,
          framework_name: parts[0].trim(),
          violated_section_clause: parts[1].trim(),
          reason: parts.slice(2).join(':').trim(),
          references: {
            filename: parts[0].trim(),
          },
        };
      }
      if (parts.length === 2) {
        return {
          no: idx + 1,
          framework_name: parts[0].trim(),
          violated_section_clause: parts[1].trim(),
          reason: '',
          references: { filename: parts[0].trim() },
        };
      }
      return {
        no: idx + 1,
        framework_name: line,
        violated_section_clause: '',
        reason: '',
        references: { filename: line },
      };
    });
  }
}
