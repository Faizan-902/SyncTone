/**
 * Utility to extract inline EPUB illustration image URLs and clean text from segments.
 * Segments may contain `seg.image_url` or `[IMAGE:/static/covers/...]` in `seg.text`.
 */
export function parseSegmentImage(seg) {
  if (!seg) return { imgUrl: null, cleanText: '' };
  let imgUrl = seg.image_url || null;
  let cleanText = seg.text || '';

  if (typeof cleanText === 'string') {
    const match = cleanText.match(/\[IMAGE:(.*?)\]/);
    if (match) {
      if (!imgUrl) {
        imgUrl = match[1].trim();
      }
      cleanText = cleanText.replace(/\[IMAGE:.*?\]/g, '').trim();
    }
  }

  return { imgUrl, cleanText };
}

/**
 * Fallback handler for cover and chapter illustration URLs so `/static/covers/...`
 * and `/covers/...` seamlessly cross-retry before hiding/falling back.
 */
export function handleCoverImageError(e, onFinalFailure) {
  const img = e?.currentTarget;
  if (!img) return;
  const src = img.getAttribute('src') || '';
  if (!img.dataset.fallbackTried) {
    img.dataset.fallbackTried = '1';
    if (src.startsWith('/static/covers/')) {
      img.src = src.replace('/static/covers/', '/covers/');
      return;
    }
    if (src.startsWith('/covers/')) {
      img.src = src.replace('/covers/', '/static/covers/');
      return;
    }
  }
  img.style.display = 'none';
  if (typeof onFinalFailure === 'function') {
    onFinalFailure(img);
  }
}

const HTML_ENTITY_MAP = {
  '&nbsp;': ' ',
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
  '&rsquo;': '’',
  '&lsquo;': '‘',
  '&rdquo;': '”',
  '&ldquo;': '“',
  '&mdash;': '—',
  '&ndash;': '–',
  '&hellip;': '…',
};

/**
 * Strips HTML markup (e.g. `<p>`, `<i>`, `<a href="...">`) from pasted or
 * imported blurbs/synopses while preserving paragraph breaks.
 */
export function stripHtmlText(raw) {
  if (!raw || typeof raw !== 'string') return '';
  if (!raw.includes('<') && !raw.includes('&')) return raw.trim();

  return raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|h[1-6]|li|blockquote|article|section)>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(?:nbsp|amp|lt|gt|quot|#39|apos|rsquo|lsquo|rdquo|ldquo|mdash|ndash|hellip);/gi, (m) => {
      return HTML_ENTITY_MAP[m.toLowerCase()] ?? m;
    })
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export const SYNOPSIS_MAX_LENGTH = 380;

/**
 * Strips HTML and caps synopsis length at `maxLen` characters, preferring a clean
 * sentence or word boundary so hero cards stay compact.
 */
export function truncateSynopsis(raw, maxLen = SYNOPSIS_MAX_LENGTH) {
  const clean = stripHtmlText(raw);
  if (clean.length <= maxLen) return clean;

  const sliced = clean.slice(0, maxLen);
  const lastSentenceEnd = Math.max(
    sliced.lastIndexOf('. '),
    sliced.lastIndexOf('! '),
    sliced.lastIndexOf('? ')
  );
  if (lastSentenceEnd >= Math.floor(maxLen * 0.6)) {
    return sliced.slice(0, lastSentenceEnd + 1).trim();
  }

  const lastSpace = sliced.lastIndexOf(' ');
  const trimmed = lastSpace > 0 ? sliced.slice(0, lastSpace) : sliced;
  return `${trimmed.replace(/[,;:\s]+$/, '')}...`;
}
