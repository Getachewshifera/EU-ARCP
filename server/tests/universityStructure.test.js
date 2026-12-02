const assert = require('node:assert/strict');
const test = require('node:test');
const mongoose = require('mongoose');
const University = require('../models/University');
const College = require('../models/College');
const Department = require('../models/Department');
const AcademicYear = require('../models/AcademicYear');
const Program = require('../models/Program');
const Course = require('../models/Course');
const {
  getUniversityStructure,
  getAcademicStructure,
} = require('../controllers/universityController');

test('university structure returns its nested colleges, departments, years, programs, and courses', async () => {
  const universityId = new mongoose.Types.ObjectId();
  const collegeId = new mongoose.Types.ObjectId();
  const departmentId = new mongoose.Types.ObjectId();
  const yearId = new mongoose.Types.ObjectId();
  const programId = new mongoose.Types.ObjectId();
  const courseId = new mongoose.Types.ObjectId();
  const directCourseId = new mongoose.Types.ObjectId();
  const models = [
    [University, 'findById'],
    [College, 'find'],
    [Department, 'find'],
    [AcademicYear, 'find'],
    [Program, 'find'],
    [Course, 'find'],
  ];
  const originals = models.map(([Model, method]) => [Model, method, Model[method]]);
  const records = {
    university: { _id: universityId, name: 'Debre Berhan University' },
    colleges: [{ _id: collegeId, university: universityId, name: 'Computing Science College' }],
    departments: [{ _id: departmentId, college: collegeId, name: 'Software Engineering' }],
    academicYears: [{ _id: yearId, program: programId, name: 'Year 1' }],
    programs: [{ _id: programId, department: departmentId, name: 'BSc Software Engineering' }],
    courses: [
      { _id: courseId, department: departmentId, program: programId, name: 'Programming I' },
      { _id: directCourseId, department: departmentId, name: 'General Studies' },
    ],
  };
  const response = {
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
    University.findById = () => ({ lean: async () => records.university });
    College.find = () => ({ sort() { return this; }, lean: async () => records.colleges });
    Department.find = () => ({ sort() { return this; }, lean: async () => records.departments });
    AcademicYear.find = () => ({ sort() { return this; }, lean: async () => records.academicYears });
    Program.find = () => ({ sort() { return this; }, lean: async () => records.programs });
    Course.find = () => ({ sort() { return this; }, lean: async () => records.courses });

    await getUniversityStructure({ params: { id: String(universityId) } }, response, (error) => { throw error; });

    const university = response.body.structure;
    const department = university.colleges[0].departments[0];
    assert.equal(university.name, records.university.name);
    assert.equal(department.programs[0].academicYears[0].name, 'Year 1');
    assert.equal(department.programs[0].courses[0].name, 'Programming I');
    assert.equal(department.courses[0].name, 'General Studies');
  } finally {
    originals.forEach(([Model, method, original]) => { Model[method] = original });
  }
});

test('academic structure endpoint returns only the selected university editable hierarchy', async () => {
  const universityId = new mongoose.Types.ObjectId();
  const collegeId = new mongoose.Types.ObjectId();
  const departmentId = new mongoose.Types.ObjectId();
  const programId = new mongoose.Types.ObjectId();
  const yearId = new mongoose.Types.ObjectId();
  const models = [
    [University, 'findById'],
    [College, 'find'],
    [Department, 'find'],
    [Program, 'find'],
    [AcademicYear, 'find'],
  ];
  const originals = models.map(([Model, method]) => [Model, method, Model[method]]);
  const response = {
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
    University.findById = () => ({ lean: async () => ({ _id: universityId, name: 'Selected University' }) });
    College.find = () => ({ sort() { return this; }, lean: async () => [{ _id: collegeId, university: universityId, name: 'College A' }] });
    Department.find = () => ({ sort() { return this; }, lean: async () => [{ _id: departmentId, college: collegeId, name: 'Department A' }] });
    Program.find = () => ({ sort() { return this; }, lean: async () => [{ _id: programId, department: departmentId, name: 'Program A' }] });
    AcademicYear.find = () => ({ sort() { return this; }, lean: async () => [{ _id: yearId, program: programId, name: 'Year 1' }] });

    await getAcademicStructure({ params: { id: String(universityId) } }, response, (error) => { throw error; });

    assert.equal(response.body.structure.universityId, String(universityId));
    assert.deepEqual(response.body.structure.colleges[0].departments[0].programs[0].years.map((year) => year.name), ['Year 1']);
    assert.equal(response.body.structure.colleges[0]._id, String(collegeId));
  } finally {
    originals.forEach(([Model, method, original]) => { Model[method] = original });
  }
});
