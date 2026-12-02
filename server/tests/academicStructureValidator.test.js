const assert = require('node:assert/strict');
const test = require('node:test');
const mongoose = require('mongoose');
const { validateAcademicStructure } = require('../validators/academicStructureValidator');

function validStructure() {
  return {
    colleges: [{
      _id: new mongoose.Types.ObjectId().toString(),
      name: 'College of Computing Science',
      description: '',
      departments: [{
        _id: new mongoose.Types.ObjectId().toString(),
        name: 'Software Engineering',
        description: '',
        programs: [{
          _id: new mongoose.Types.ObjectId().toString(),
          name: 'Software Engineering',
          degree: 'BSc',
          duration: 4,
          description: '',
          years: [{
            _id: new mongoose.Types.ObjectId().toString(),
            name: 'Year 1',
            description: '',
          }],
        }],
      }],
    }],
  };
}

test('academic structure validation preserves valid nested records and ids', () => {
  const input = validStructure();
  const result = validateAcademicStructure(input);

  assert.equal(result.error, undefined);
  assert.equal(result.value.colleges[0]._id, input.colleges[0]._id);
  assert.equal(result.value.colleges[0].departments[0].programs[0].years[0].name, 'Year 1');
});

test('academic structure validation rejects empty and duplicate sibling names', () => {
  const emptyName = validStructure();
  emptyName.colleges[0].departments[0].programs[0].years[0].name = ' ';
  assert.match(validateAcademicStructure(emptyName).error, /year name cannot be empty/i);

  const duplicate = validStructure();
  duplicate.colleges.push({ name: 'college of computing science', description: '', departments: [] });
  assert.match(validateAcademicStructure(duplicate).error, /duplicate college name/i);
});

test('academic structure validation rejects duplicate ids and unsupported fields', () => {
  const duplicateIds = validStructure();
  duplicateIds.colleges[0].departments[0].programs[0].years[0]._id = duplicateIds.colleges[0]._id;
  assert.match(validateAcademicStructure(duplicateIds).error, /ids must be unique/i);

  const unsupportedField = validStructure();
  unsupportedField.colleges[0].university = new mongoose.Types.ObjectId().toString();
  assert.match(validateAcademicStructure(unsupportedField).error, /supported fields/i);
});

test('academic structure validation rejects invalid program duration and malformed ids', () => {
  const invalidDuration = validStructure();
  invalidDuration.colleges[0].departments[0].programs[0].duration = 0;
  assert.match(validateAcademicStructure(invalidDuration).error, /duration/i);

  const invalidId = validStructure();
  invalidId.colleges[0]._id = 'not-an-object-id';
  assert.match(validateAcademicStructure(invalidId).error, /id is invalid/i);
});
