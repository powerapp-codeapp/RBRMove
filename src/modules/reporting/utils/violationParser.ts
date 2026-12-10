import { parseReferenceItems } from '../../../utils/referenceUtils';

export interface ViolationItem {
  number: string;
  linkText: string;
  title: string;
  detail: string;
}

export interface ParsedViolations {
  mainText: string;
  hasViolations: boolean;
  subTitle: string;
  items: ViolationItem[];
}

/**
 * Combines finding condition narrative (`rawText`) with actual `nonComplianceReferences`
 * from the issue so Pane 3 preview and PDF export strictly reflect real references.
 * Returns `hasViolations: false` with empty items when the issue has no references.
 */
export function parseDescriptionWithViolations(
  rawText: string = '',
  nonComplianceReferences?: string | any[]
): ParsedViolations {
  const mainText = rawText && rawText.includes('Violation Reference')
    ? rawText.split('Violation Reference')[0].trim()
    : rawText || '';

  const refItems = parseReferenceItems(nonComplianceReferences);
  if (refItems.length === 0) {
    return {
      mainText,
      hasViolations: false,
      subTitle: '',
      items: [],
    };
  }

  return {
    mainText,
    hasViolations: true,
    subTitle: '',
    items: refItems.map((ref, idx) => ({
      number: String(idx + 1),
      linkText: ref.framework_name || 'Reference',
      title: ref.violated_section_clause || '',
      detail: ref.reason || '',
    })),
  };
}
