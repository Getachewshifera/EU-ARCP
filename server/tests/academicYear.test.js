const assert = require('node:assert/strict');
const test = require('node:test');
const mongoose = require('mongoose');
const AcademicYear = require('../models/AcademicYear');
const College = require('../models/College');
const Course = require('../models/Course');
const Department = require('../models/Department');
const Program = require('../models/Program');
const createResourceController = require('../controllers/resourceController');
const { validateAndNormalizeReferences } = createResourceController;

test('academic years require a program hierarchy and are unique within a program', async () => {
  const university = new mongoose.Types.ObjectId();
  const college = new mongoose.Types.ObjectId();
  const department = new mongoose.Types.ObjectId();
  const program = new mongoose.Types.ObjectId();

  await assert.doesNotReject(new AcademicYear({
    name: 'Year 1',
    university,
    college,
    department,
    program,
  }).validate());
  await assert.rejects(new AcademicYear({ name: 'Year 1' }).validate());
  assert.ok(AcademicYear.schema.indexes().some(([keys, options]) => (
    keys.name === 1 && keys.program === 1 && options.unique
  )));
});

test('academic year references must match its selected program hierarchy', async () => {
  const universityId = new mongoose.Types.ObjectId();
  const collegeId = new mongoose.Types.ObjectId();
  const departmentId = new mongoose.Types.ObjectId();
  const programId = new mongoose.Types.ObjectId();
  const originalDepartmentFindById = Department.findById;
  const originalCollegeFindById = College.findById;
  const originalProgramFindById = Program.findById;
  const query = (value) => ({
    select() { return this; },
    async lean() { return value; },
  });

  try {
    Department.findById = () => query({ college: collegeId });
    College.findById = () => query({ university: universityId });
    Program.findById = () => query({ _id: programId, department: departmentId });
    const values = {
      name: 'Year 1',
      university: universityId,
      college: collegeId,
      department: departmentId,
      program: programId,
    };

    assert.equal(await validateAndNormalizeReferences(AcademicYear, values), '');
    assert.equal(String(values.university), String(universityId));
    assert.equal(String(values.college), String(collegeId));

    values.college = new mongoose.Types.ObjectId();
    assert.match(
      await validateAndNormalizeReferences(AcademicYear, values),
      /college containing the selected department/,
    );
  } finally {
    Department.findById = originalDepartmentFindById;
    College.findById = originalCollegeFindById;
    Program.findById = originalProgramFindById;
  }
});

test('departments with academic years cannot be deleted', async () => {
  const departmentId = new mongoose.Types.ObjectId();
  const originalProgramExists = Program.exists;
  const originalCourseExists = Course.exists;
  const originalAcademicYearExists = AcademicYear.exists;
  const response = {
    statusCode: 0,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };

  try {
    Program.exists = async () => null;
    Course.exists = async () => null;
    AcademicYear.exists = async () => ({ _id: new mongoose.Types.ObjectId() });
    await createResourceController(Department).remove(
      { params: { id: String(departmentId) } },
      response,
      (error) => { throw error; },
    );

    assert.equal(response.statusCode, 409);
    assert.match(response.body.message, /academic years reference it/);
  } finally {
    Program.exists = originalProgramExists;
    Course.exists = originalCourseExists;
    AcademicYear.exists = originalAcademicYearExists;
  }
});
