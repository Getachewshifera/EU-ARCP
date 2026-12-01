const HEX_COLOR = /^#[0-9a-f]{6}$/i;

function validateChatAppearance(input) {
  const allowedFields = new Set(['backgroundColor', 'textColor']);
  if (!input || typeof input !== 'object' || Array.isArray(input)
    || !Object.keys(input).length
    || Object.keys(input).some((field) => !allowedFields.has(field))) {
    return { error: 'Provide a private chat background color or text color.' };
  }

  const value = {};
  for (const field of Object.keys(input)) {
    if (typeof input[field] !== 'string' || !HEX_COLOR.test(input[field])) {
      return { error: `${field} must be a six-digit hexadecimal color.` };
    }
    value[field] = input[field].toLowerCase();
  }

  return { value };
}

module.exports = { validateChatAppearance };
