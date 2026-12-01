const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const MAX_LENGTHS = {
  brandName: 80,
  pageTitle: 160,
  pageDescription: 300,
  headerSubtitle: 120,
  logoUrl: 2048,
  heroEyebrow: 100,
  heroTitle: 300,
  heroDescription: 1200,
  heroImageUrl: 2048,
  heroImageAlt: 160,
  heroCaption: 250,
  aboutTitle: 200,
  aboutContent: 5000,
  aboutTagline: 200,
  aboutTaglineDescription: 300,
  footerText: 250,
};
const IMAGE_FIELDS = new Set(['logoUrl', 'heroImageUrl']);

function validateAppearance(input) {
  const allowedFields = new Set(['primaryColor', 'backgroundColor', ...Object.keys(MAX_LENGTHS)]);
  if (!input || typeof input !== 'object' || Array.isArray(input)
    || !Object.keys(input).length
    || Object.keys(input).some((field) => !allowedFields.has(field))) {
    return { error: 'Provide one or more supported appearance or website content settings.' };
  }

  const value = {};
  for (const field of Object.keys(input)) {
    if (field === 'primaryColor' || field === 'backgroundColor') {
      if (typeof input[field] !== 'string' || !HEX_COLOR.test(input[field])) {
        return { error: `${field} must be a six-digit hexadecimal color.` };
      }
      value[field] = input[field].toLowerCase();
      continue;
    }

    if (typeof input[field] !== 'string' || input[field].length > MAX_LENGTHS[field]) {
      return { error: `${field} must be text no longer than ${MAX_LENGTHS[field]} characters.` };
    }

    const text = input[field].trim();
    if (IMAGE_FIELDS.has(field) && text) {
      if (text.startsWith('/') && !text.startsWith('//') && !text.includes('\\')) {
        value[field] = text;
        continue;
      }
      try {
        const url = new URL(text);
        if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
          return { error: `${field} must be a valid HTTP or HTTPS image URL.` };
        }
      } catch {
        return { error: `${field} must be a valid HTTP or HTTPS image URL.` };
      }
    }
    value[field] = text;
  }

  return { value };
}

module.exports = { validateAppearance };
