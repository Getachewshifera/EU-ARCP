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
const COLOR_FIELDS = new Set([
  'primaryColor',
  'backgroundColor',
  'headerBackgroundColor',
  'headerTextColor',
  'footerBackgroundColor',
  'footerTextColor',
  'cardBackgroundColor',
  'textColor',
  'animationColor',
]);

function validateAppearance(input) {
  const allowedFields = new Set([
    ...COLOR_FIELDS,
    'imageBrightness',
    'animationsEnabled',
    'transitionDuration',
    'animationStyle',
    ...Object.keys(MAX_LENGTHS),
  ]);
  if (!input || typeof input !== 'object' || Array.isArray(input)
    || !Object.keys(input).length
    || Object.keys(input).some((field) => !allowedFields.has(field))) {
    return { error: 'Provide one or more supported appearance or website content settings.' };
  }

  const value = {};
  for (const field of Object.keys(input)) {
    if (COLOR_FIELDS.has(field)) {
      if (input[field] === null) {
        if (field === 'animationColor') {
          return { error: 'animationColor must be a six-digit hexadecimal color.' };
        }
        value[field] = null;
        continue;
      }
      if (typeof input[field] !== 'string' || !HEX_COLOR.test(input[field])) {
        return { error: `${field} must be a six-digit hexadecimal color.` };
      }
      value[field] = input[field].toLowerCase();
      continue;
    }

    if (field === 'imageBrightness') {
      if (!Number.isInteger(input[field]) || input[field] < 50 || input[field] > 150) {
        return { error: 'imageBrightness must be a whole number between 50 and 150.' };
      }
      value[field] = input[field];
      continue;
    }

    if (field === 'animationsEnabled') {
      if (typeof input[field] !== 'boolean') {
        return { error: 'animationsEnabled must be a boolean.' };
      }
      value[field] = input[field];
      continue;
    }

    if (field === 'transitionDuration') {
      if (!Number.isInteger(input[field]) || input[field] < 0 || input[field] > 1000) {
        return { error: 'transitionDuration must be a whole number between 0 and 1000.' };
      }
      value[field] = input[field];
      continue;
    }

    if (field === 'animationStyle') {
      if (!['fade', 'slide', 'scale'].includes(input[field])) {
        return { error: 'animationStyle must be fade, slide, or scale.' };
      }
      value[field] = input[field];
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
