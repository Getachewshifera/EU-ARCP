const mongoose = require('mongoose');

const FIELD_LIMITS = {
  college: { name: 160, description: 2000 },
  department: { name: 160, description: 2000 },
  program: { name: 160, degree: 80, description: 2000 },
  year: { name: 50, description: 2000 },
};
const MAX_TOTAL_RECORDS = 5000;

function normalizeText(value, field, limit, required = false) {
  if (typeof value !== 'string') {
    return { error: `${field} must be text.` };
  }
  const text = value.trim();
  if (required && !text) return { error: `${field} cannot be empty.` };
  if (text.length > limit) return { error: `${field} cannot exceed ${limit} characters.` };
  return { value: text };
}

function normalizeList(records, type, seenIds, recordCount) {
  if (!Array.isArray(records) || records.length > 500) {
    return { error: `${type} must be a list with no more than 500 records.` };
  }

  const allowedFields = {
    college: ['_id', 'name', 'description', 'departments'],
    department: ['_id', 'name', 'description', 'programs'],
    program: ['_id', 'name', 'degree', 'duration', 'description', 'years'],
    year: ['_id', 'name', 'description'],
  }[type];
  const output = [];
  const names = new Set();

  for (const record of records) {
    recordCount.value += 1;
    if (recordCount.value > MAX_TOTAL_RECORDS) {
      return { error: `Academic structure cannot contain more than ${MAX_TOTAL_RECORDS} records.` };
    }
    if (!record || typeof record !== 'object' || Array.isArray(record)
      || Object.keys(record).some((field) => !allowedFields.includes(field))) {
      return { error: `Each ${type} must contain only supported fields.` };
    }

    const limits = FIELD_LIMITS[type];
    const name = normalizeText(record.name, `${type} name`, limits.name, true);
    if (name.error) return name;
    const normalizedName = name.value.toLocaleLowerCase();
    if (names.has(normalizedName)) return { error: `Duplicate ${type} name: ${name.value}.` };
    names.add(normalizedName);

    const item = { name: name.value };
    if (record._id !== undefined) {
      if (typeof record._id !== 'string' || !mongoose.isValidObjectId(record._id)) {
        return { error: `${type} id is invalid.` };
      }
      const id = record._id.toLowerCase();
      if (seenIds.has(id)) return { error: 'Record ids must be unique within the academic structure.' };
      seenIds.add(id);
      item._id = id;
    }

    const description = normalizeText(record.description ?? '', `${type} description`, limits.description);
    if (description.error) return description;
    item.description = description.value;

    if (type === 'program') {
      const degree = normalizeText(record.degree ?? '', 'Program degree', limits.degree);
      if (degree.error) return degree;
      item.degree = degree.value;
      if (record.duration !== undefined && record.duration !== null && record.duration !== '') {
        const duration = Number(record.duration);
        if (!Number.isInteger(duration) || duration < 1 || duration > 20) {
          return { error: 'Program duration must be a whole number between 1 and 20.' };
        }
        item.duration = duration;
      }
    }

    if (type === 'college') {
      const departments = normalizeList(record.departments, 'department', seenIds, recordCount);
      if (departments.error) return departments;
      item.departments = departments.value;
    } else if (type === 'department') {
      const programs = normalizeList(record.programs, 'program', seenIds, recordCount);
      if (programs.error) return programs;
      item.programs = programs.value;
    } else if (type === 'program') {
      const years = normalizeList(record.years, 'year', seenIds, recordCount);
      if (years.error) return years;
      item.years = years.value;
    }

    output.push(item);
  }

  return { value: output };
}

function validateAcademicStructure(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)
    || Object.keys(input).length !== 1 || !Object.hasOwn(input, 'colleges')) {
    return { error: 'Provide the complete academic structure with a colleges list.' };
  }

  const result = normalizeList(input.colleges, 'college', new Set(), { value: 0 });
  if (result.error) return result;
  return { value: { colleges: result.value } };
}

module.exports = { validateAcademicStructure };
