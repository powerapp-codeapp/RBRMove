/**
 * Converts rich-text HTML (e.g. from Tiptap / SharedAiRichTextInput) into clean single-line plain text
 * suitable for navigation cards, headers, modal titles, tooltips, and toast notifications.
 */
export function stripHtmlToText(value?: string | null): string {
  if (!value) return '';
  const raw = String(value);

  // Fast path when there are no HTML tags or character entities
  if (!/<\/?[a-z!/][\s\S]*?>/i.test(raw) && !/&[a-z#0-9]+;/i.test(raw)) {
    return raw.trim();
  }

  // Insert spaces at block/line-break boundaries so paragraphs/list items do not concatenate
  const spaced = raw
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(p|div|li|h[1-6]|blockquote|tr)>/gi, ' ');

  if (typeof DOMParser !== 'undefined') {
    try {
      const doc = new DOMParser().parseFromString(spaced, 'text/html');
      const text = doc.body?.textContent ?? '';
      return text.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
    } catch {
      // Fall through to regex fallback
    }
  }

  return spaced
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Checks whether a string appears to contain HTML markup.
 */
export function isHtmlString(value?: string | null): boolean {
  if (!value) return false;
  return /<\/?[a-z][\s\S]*?>/i.test(String(value));
}

/**
 * Sanitizes rich-text HTML for safe read-only preview rendering (removing scripts, iframes, and inline event handlers).
 */
export function sanitizeRichHtml(html?: string | null): string {
  if (!html) return '';
  const raw = String(html);

  if (typeof DOMParser !== 'undefined') {
    try {
      const doc = new DOMParser().parseFromString(raw, 'text/html');
      const blocked = doc.body.querySelectorAll('script, style, iframe, object, embed, link, meta');
      blocked.forEach((el) => el.remove());

      const allElements = doc.body.querySelectorAll('*');
      allElements.forEach((el) => {
        for (const attr of Array.from(el.attributes)) {
          const name = attr.name.toLowerCase();
          const val = attr.value.trim().toLowerCase();
          if (name.startsWith('on') || ((name === 'href' || name === 'src') && val.startsWith('javascript:'))) {
            el.removeAttribute(attr.name);
          }
        }
      });

      return doc.body.innerHTML;
    } catch {
      // Fall through to basic regex strip
    }
  }

  return raw
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/\son\w+="[^"]*"/gi, '')
    .replace(/\son\w+='[^']*'/gi, '');
}
