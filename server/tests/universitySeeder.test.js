const assert = require('node:assert/strict');
const test = require('node:test');
const mongoose = require('mongoose');
const University = require('../models/University');
const College = require('../models/College');
const Department = require('../models/Department');
const Program = require('../models/Program');
const { seedUniversities, universities } = require('../seeders/universitySeeder');

function matches(record, filter) {
  return Object.entries(filter).every(([key, expected]) => {
    if (expected && typeof expected === 'object' && Array.isArray(expected.$in)) {
      return expected.$in.some((value) => String(record[key]) === String(value));
    }
    return String(record[key]) === String(expected);
  });
}

function query(records) {
  return {
    select() {
      return this;
    },
    async lean() {
      return records;
    },
  };
}

test('university seeding fills existing structures idempotently without overwriting records', async () => {
  const models = [University, College, Department, Program];
  const originals = models.map((Model) => ({
    Model,
    bulkWrite: Model.bulkWrite,
    find: Model.find,
  }));
  const stores = new Map(models.map((Model) => [Model, []]));
  const existingUniversity = new University({
    name: universities[0],
    country: 'Ethiopia',
    website: 'https://existing.example',
  });
  const existingCollege = new College({
    name: 'College of Business and Economics',
    university: existingUniversity._id,
    description: 'Existing college description',
  });
  stores.get(University).push(existingUniversity.toObject());
  stores.get(College).push(existingCollege.toObject());

  try {
    for (const Model of models) {
      Model.find = (filter) => query(stores.get(Model).filter((record) => matches(record, filter)));
      Model.bulkWrite = async (operations) => {
        const records = stores.get(Model);
        for (const { updateOne } of operations) {
          const existing = records.find((record) => matches(record, updateOne.filter));
          if (!existing) {
            records.push({
              _id: new mongoose.Types.ObjectId(),
              ...updateOne.update.$setOnInsert,
            });
          }
        }
        return { upsertedCount: operations.length };
      };
    }

    await seedUniversities({ connectIfNeeded: false });

    const expectedUniversityCount = universities.length;
    const firstSeedCounts = new Map(models.map((Model) => [Model, stores.get(Model).length]));
    assert.equal(stores.get(University).length, expectedUniversityCount);
    assert.equal(stores.get(University).find((record) => record.name === universities[0]).website, 'https://existing.example');
    assert.equal(stores.get(College).find((record) => record._id.equals(existingCollege._id)).description, 'Existing college description');
    assert.equal(
      stores.get(Department).filter((record) => String(record.university) === String(existingUniversity._id)).length,
      30,
      'missing departments should be added even when their college already exists',
    );

    await seedUniversities({ connectIfNeeded: false });

    for (const Model of models) {
      assert.equal(stores.get(Model).length, firstSeedCounts.get(Model), `${Model.modelName} should not be duplicated`);
    }
  } finally {
    for (const { Model, bulkWrite, find } of originals) {
      Model.bulkWrite = bulkWrite;
      Model.find = find;
    }
  }
});
