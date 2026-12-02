const assert = require('node:assert/strict');
const test = require('node:test');
const mongoose = require('mongoose');
const AcademicYear = require('../models/AcademicYear');
const College = require('../models/College');
const Course = require('../models/Course');
const Department = require('../models/Department');
const Material = require('../models/Material');
const Program = require('../models/Program');
const RegistrationRequest = require('../models/RegistrationRequest');
const University = require('../models/University');
const User = require('../models/User');
const { replaceAcademicStructure } = require('../controllers/universityController');

function makeQuery(resolve) {
  return {
    session() { return this; },
    select() { return this; },
    sort() { return this; },
    async lean() { return resolve(); },
  };
}

test('saving a complete structure persists nested records without replacing another university', async () => {
  const universityId = new mongoose.Types.ObjectId();
  const otherUniversityId = new mongoose.Types.ObjectId();
  const otherCollege = new College({
    name: 'Other University College',
    university: otherUniversityId,
  });
  const stores = new Map([
    [College, [otherCollege]],
    [Department, []],
    [Program, []],
    [AcademicYear, []],
  ]);
  const originals = {
    startSession: mongoose.startSession,
    findById: new Map([University, College, Department, Program, AcademicYear].map((Model) => [Model, Model.findById])),
    find: new Map([College, Department, Program, AcademicYear].map((Model) => [Model, Model.find])),
    bulkWrite: new Map([College, Department, Program, AcademicYear].map((Model) => [Model, Model.bulkWrite])),
    updateMany: new Map([User, RegistrationRequest, Course, Material].map((Model) => [Model, Model.updateMany])),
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
    mongoose.startSession = async () => ({
      async withTransaction(callback) { await callback(); },
      async endSession() {},
    });

    University.findById = () => makeQuery(() => ({ _id: universityId, name: 'Selected University' }));
    for (const [Model, list] of stores) {
      Model.find = (filter) => makeQuery(() => {
        const records = list.map((record) => record.toObject());
        if (filter.university) {
          return records.filter((record) => String(record.university) === String(filter.university));
        }
        const parent = filter.college || filter.department;
        if (parent?.$in) {
          const field = filter.college ? 'college' : 'department';
          const ids = new Set(parent.$in.map(String));
          return records.filter((record) => ids.has(String(record[field])));
        }
        return records;
      });
      Model.bulkWrite = async (operations) => {
        for (const operation of operations) {
          if (!operation.updateOne) continue;
          const { filter, update } = operation.updateOne;
          const existing = list.find((record) => String(record._id) === String(filter._id));
          if (existing) existing.set(update.$set);
          else list.push(new Model({ _id: filter._id, ...update.$set }));
        }
        return { matchedCount: operations.length, modifiedCount: operations.length };
      };
      Model.findById = (id) => makeQuery(() => (
        list.find((record) => String(record._id) === String(id))?.toObject() || null
      ));
    }

    Department.findById = (id) => makeQuery(() => {
      const department = stores.get(Department).find((record) => String(record._id) === String(id));
      return department ? { college: department.college } : null;
    });
    for (const Model of [User, RegistrationRequest, Course, Material]) {
      Model.updateMany = async () => ({ matchedCount: 0, modifiedCount: 0 });
    }

    await replaceAcademicStructure({
      params: { id: String(universityId) },
      body: {
        colleges: [{
          name: 'Computing Science',
          description: '',
          departments: [{
            name: 'Software Engineering',
            description: '',
            programs: [{
              name: 'Software Engineering',
              degree: 'BSc',
              duration: 4,
              description: '',
              years: [{ name: 'Year 1', description: '' }],
            }],
          }],
        }],
      },
    }, response, (error) => { throw error; });

    assert.equal(response.statusCode, undefined);
    const savedStructure = response.body.structure;
    const savedDepartment = savedStructure.colleges[0].departments[0];
    const savedProgram = savedDepartment.programs[0];
    assert.match(savedStructure.colleges[0]._id, /^[a-f\d]{24}$/i);
    assert.match(savedDepartment._id, /^[a-f\d]{24}$/i);
    assert.match(savedProgram._id, /^[a-f\d]{24}$/i);
    assert.equal(savedProgram.years[0].name, 'Year 1');
    assert.equal(stores.get(College).find((record) => String(record._id) === String(otherCollege._id)).name, 'Other University College');
    assert.equal(stores.get(College).filter((record) => String(record.university) === String(otherUniversityId)).length, 1);
    assert.equal(stores.get(College).filter((record) => String(record.university) === String(universityId)).length, 1);
  } finally {
    mongoose.startSession = originals.startSession;
    for (const [Model, method] of originals.findById) Model.findById = method;
    for (const [Model, method] of originals.find) Model.find = method;
    for (const [Model, method] of originals.bulkWrite) Model.bulkWrite = method;
    for (const [Model, method] of originals.updateMany) Model.updateMany = method;
  }
});
