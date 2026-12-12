// Purpose: Creates initial Ethiopian academic data.
const mongoose = require('mongoose');
const { connectDatabase } = require('../config/database');
const { MONGODB_URI } = require('../config/environment');
const University = require('../models/University');
const College = require('../models/College');
const Department = require('../models/Department');
const Program = require('../models/Program');

const universities = [
  'Addis Ababa University',
  'Addis Ababa Science and Technology University',
  'Adama Science and Technology University',
  'Afar Region University',
  'Aksum University',
  'Ambo University',
  'Arba Minch University',
  'Asosa University',
  'Bahir Dar University',
  'Bule Hora University',
  'Debre Berhan University',
  'Debre Markos University',
  'Dilla University',
  'Dire Dawa University',
  'Ethiopian Civil Service University',
  'Ethiopian Institute of Architecture, Building Construction and City Development',
  'Ethiopian Management Institute',
  'Gambella University',
  'Haramaya University',
  'Hawassa University',
  'Jimma University',
  'Jinka University',
  'Kotebe University of Education',
  'Madda Walabu University',
  'Mekelle University',
  'Metu University',
  'Mizan-Tepi University',
  'Oda Bultum University',
  'Rift Valley University',
  'Samara University',
  'Semera University',
  'St. Mary University',
  'Sodo University',
  'University of Gondar',
  'Unity University',
  'Wachemo University',
  'Wolaita Sodo University',
  'Wollo University',
  'Wollega University',
  'Wolkite University',
];

const defaultCollegeTemplates = [
  'College of Business and Economics',
  'College of Social Sciences and Humanities',
  'College of Natural and Computational Sciences',
  'College of Engineering',
  'College of Health Sciences',
];

const defaultDepartmentTemplates = [
  'Business Administration',
  'Economics',
  'Computer Science',
  'Civil Engineering',
  'Nursing',
  'Psychology',
  'Biology',
  'Mathematics',
];

const academicStructure = {
  'Addis Ababa University': {
    colleges: ['College of Business and Economics', 'College of Social Sciences', 'College of Health Sciences', 'College of Natural and Computational Sciences', 'College of Education and Behavioral Studies'],
    departments: ['Business Administration', 'Economics', 'Accounting', 'Psychology', 'Sociology', 'Computer Science', 'Statistics', 'Biology', 'Chemistry', 'Nursing', 'Public Health'],
  },
  'Addis Ababa Science and Technology University': {
    colleges: ['College of Engineering', 'College of Applied Sciences', 'College of Architecture and Construction', 'College of Business and Management'],
    departments: ['Civil Engineering', 'Mechanical Engineering', 'Computer Engineering', 'Architecture', 'Construction Management', 'Electrical Engineering'],
  },
  'Adama Science and Technology University': {
    colleges: ['College of Engineering', 'College of Agriculture', 'College of Natural Sciences', 'College of Business and Economics'],
    departments: ['Computer Science', 'Civil Engineering', 'Electrical Engineering', 'Agricultural Economics', 'Soil Science', 'Business Administration'],
  },
  'Aksum University': {
    colleges: ['College of Business and Economics', 'College of Social Sciences and Humanities', 'College of Health Sciences', 'College of Engineering'],
    departments: ['Marketing Management', 'Economics', 'English Language', 'Sociology', 'Public Health', 'Civil Engineering'],
  },
  'Ambo University': {
    colleges: ['College of Natural and Computational Sciences', 'College of Education and Behavioral Studies', 'College of Agriculture and Veterinary Sciences'],
    departments: ['Mathematics', 'Biology', 'Chemistry', 'Physics', 'Education', 'Animal Science'],
  },
  'Arba Minch University': {
    colleges: ['College of Natural Sciences', 'College of Business and Economics', 'College of Social Sciences and Humanities', 'College of Engineering'],
    departments: ['Computer Science', 'Business Administration', 'Economics', 'Civil Engineering', 'Geology', 'English Language'],
  },
  'Bahir Dar University': {
    colleges: ['College of Agriculture and Environmental Sciences', 'College of Science', 'College of Business and Economics', 'College of Education'],
    departments: ['Agronomy', 'Plant Science', 'Biology', 'Chemistry', 'Economics', 'Accounting', 'Mathematics'],
  },
  'Hawassa University': {
    colleges: ['College of Agriculture', 'College of Social Sciences and Humanities', 'College of Medicine and Health Sciences', 'College of Natural and Computational Sciences'],
    departments: ['Agricultural Extension', 'Sociology', 'Public Health', 'Computer Science', 'Biology', 'Chemistry'],
  },
  'Jimma University': {
    colleges: ['College of Agriculture and Veterinary Medicine', 'College of Business and Economics', 'College of Health Sciences', 'College of Natural Sciences'],
    departments: ['Veterinary Medicine', 'Agronomy', 'Business Administration', 'Economics', 'Nursing', 'Biology'],
  },
  'Mekelle University': {
    colleges: ['College of Engineering', 'College of Health Sciences', 'College of Business and Economics', 'College of Natural and Computational Sciences'],
    departments: ['Civil Engineering', 'Mechanical Engineering', 'Nursing', 'Public Health', 'Business Administration', 'Computer Science'],
  },
  'University of Gondar': {
    colleges: ['College of Medicine and Health Sciences', 'College of Social Sciences and Humanities', 'College of Natural and Computational Sciences'],
    departments: ['Medicine', 'Nursing', 'Public Health', 'Psychology', 'Chemistry', 'Physics'],
  },
  'Wollo University': {
    colleges: ['College of Business and Economics', 'College of Social Sciences and Humanities', 'College of Science and Technology'],
    departments: ['Business Administration', 'Accounting', 'Economics', 'English Language', 'Computer Science', 'Mathematics'],
  },
};

function getFailedWriteIndex(error) {
  const writeErrors = Array.isArray(error.writeErrors)
    ? error.writeErrors
    : typeof error.result?.getWriteErrors === 'function'
      ? error.result.getWriteErrors()
      : [];
  return writeErrors.find((writeError) => Number.isInteger(writeError.index))?.index;
}

async function seedUniversityStructure(university) {
  const structure = academicStructure[university.name] || {};
  const collegeNames = [...new Set(
    Array.isArray(structure.colleges) && structure.colleges.length
      ? structure.colleges
      : defaultCollegeTemplates,
  )];
  const departmentNames = [...new Set(
    (Array.isArray(structure.departments) && structure.departments.length
      ? structure.departments
      : defaultDepartmentTemplates).slice(0, 6),
  )];

  try {
    await College.bulkWrite(collegeNames.map((name) => ({
      updateOne: {
        filter: { name, university: university._id },
        update: {
          $setOnInsert: {
            name,
            university: university._id,
            description: `College in ${university.name}`,
          },
        },
        upsert: true,
      },
    })), { ordered: true });

    const colleges = await College.find({
      university: university._id,
      name: { $in: collegeNames },
    }).select('_id name').lean();
    const collegesByName = new Map(colleges.map((college) => [college.name, college]));
    const missingColleges = collegeNames.filter((name) => !collegesByName.has(name));
    if (missingColleges.length) {
      throw new Error(`Unable to resolve seeded colleges: ${missingColleges.join(', ')}.`);
    }

    const departmentOperations = colleges.flatMap((college) => departmentNames.map((name) => ({
      updateOne: {
        filter: { name, college: college._id },
        update: {
          $setOnInsert: {
            name,
            college: college._id,
            university: university._id,
          },
        },
        upsert: true,
      },
    })));
    await Department.bulkWrite(departmentOperations, { ordered: true });

    const departments = await Department.find({
      college: { $in: colleges.map((college) => college._id) },
      name: { $in: departmentNames },
    }).select('_id name college').lean();
    const seededDepartmentKeys = new Set(departments.map((department) => (
      `${String(department.college)}:${department.name}`
    )));
    const missingDepartments = colleges.flatMap((college) => departmentNames
      .filter((name) => !seededDepartmentKeys.has(`${String(college._id)}:${name}`)));
    if (missingDepartments.length) {
      throw new Error(`Unable to resolve seeded departments for ${university.name}.`);
    }

    await Program.bulkWrite(departments.map((department) => {
      const name = `${department.name} Program`;
      return {
        updateOne: {
          filter: { name, department: department._id },
          update: {
            $setOnInsert: {
              name,
              department: department._id,
              degree: 'Bachelor',
            },
          },
          upsert: true,
        },
      };
    }), { ordered: true });
  } catch (error) {
    throw new Error(`Failed to seed academic structure for ${university.name}: ${error.message}`);
  }
}

async function seedUniversities({ connectIfNeeded = true } = {}) {
  if (connectIfNeeded && mongoose.connection.readyState !== 1) {
    await connectDatabase(MONGODB_URI);
  }

  const uniqueNames = [...new Set(universities)];
  try {
    await University.bulkWrite(uniqueNames.map((name) => ({
      updateOne: {
        filter: { name },
        update: { $setOnInsert: { name, country: 'Ethiopia' } },
        upsert: true,
      },
    })), { ordered: true });
  } catch (error) {
    const failedName = uniqueNames[getFailedWriteIndex(error)];
    const context = failedName ? `university "${failedName}"` : 'Ethiopian university records';
    throw new Error(`Failed to seed ${context}: ${error.message}`);
  }

  let seededUniversities;
  try {
    seededUniversities = await University.find({ name: { $in: uniqueNames } })
      .select('_id name')
      .lean();
  } catch (error) {
    throw new Error(`Failed to load seeded Ethiopian universities: ${error.message}`);
  }
  const universitiesByName = new Map(seededUniversities.map((university) => [university.name, university]));
  const missingUniversities = uniqueNames.filter((name) => !universitiesByName.has(name));
  if (missingUniversities.length) {
    throw new Error(`Unable to resolve seeded universities: ${missingUniversities.join(', ')}.`);
  }

  const failures = [];
  const batchSize = 5;
  for (let index = 0; index < uniqueNames.length; index += batchSize) {
    const batch = uniqueNames.slice(index, index + batchSize);
    const results = await Promise.allSettled(batch.map((name) => (
      seedUniversityStructure(universitiesByName.get(name))
    )));
    failures.push(...results.filter((result) => result.status === 'rejected').map((result) => result.reason));
    if (failures.length) {
      throw new AggregateError(
        failures,
        `University seeding failed: ${failures.map((error) => error.message).join(' ')}`,
      );
    }
  }

  console.log(`Seeded ${uniqueNames.length} Ethiopian universities and academic structures.`);
}

module.exports = { seedUniversities, universities };

if (require.main === module) {
  const { ensureInitialUniversitySeeded } = require('../services/universitySeedInitializer');
  connectDatabase(MONGODB_URI)
    .then(() => ensureInitialUniversitySeeded())
    .catch((error) => {
      console.error('Unable to initialize universities:', error.message);
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
}
