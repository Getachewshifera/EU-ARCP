// Purpose: Handles university requests.
const mongoose = require('mongoose');
const University = require('../models/University');
const College = require('../models/College');
const Department = require('../models/Department');
const AcademicYear = require('../models/AcademicYear');
const Program = require('../models/Program');
const Course = require('../models/Course');
const User = require('../models/User');
const Material = require('../models/Material');
const RegistrationRequest = require('../models/RegistrationRequest');
const { validateAcademicStructure } = require('../validators/academicStructureValidator');

function useSession(query, session) {
  return session ? query.session(session) : query;
}

async function loadAcademicStructure(universityId, session) {
  const universityQuery = useSession(University.findById(universityId), session);
  const university = await universityQuery.lean();
  if (!university) return null;

  const collegeQuery = College.find({ university: university._id }).sort({ name: 1 });
  const yearQuery = AcademicYear.find({ university: university._id }).sort({ name: 1 });
  const [colleges, years] = await Promise.all([
    useSession(collegeQuery, session).lean(),
    useSession(yearQuery, session).lean(),
  ]);
  const collegeIds = colleges.map(({ _id }) => _id);
  const departmentQuery = Department.find({ college: { $in: collegeIds } }).sort({ name: 1 });
  const departments = await useSession(departmentQuery, session).lean();
  const departmentIds = departments.map(({ _id }) => _id);
  const programQuery = Program.find({ department: { $in: departmentIds } }).sort({ name: 1 });
  const programs = await useSession(programQuery, session).lean();
  const byId = (record) => String(record._id);
  const groupBy = (records, field) => {
    const groups = new Map();
    for (const record of records) {
      const key = String(record[field]);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(record);
    }
    return groups;
  };
  const departmentsByCollege = groupBy(departments, 'college');
  const programsByDepartment = groupBy(programs, 'department');
  const yearsByProgram = groupBy(years, 'program');

  return {
    universityId: byId(university),
    universityName: university.name,
    colleges: colleges.map((college) => ({
      _id: byId(college),
      name: college.name,
      description: college.description || '',
      departments: (departmentsByCollege.get(byId(college)) || [])
        .map((department) => ({
          _id: byId(department),
          name: department.name,
          description: department.description || '',
          programs: (programsByDepartment.get(byId(department)) || [])
            .map((program) => ({
              _id: byId(program),
              name: program.name,
              degree: program.degree || '',
              duration: program.duration ?? null,
              description: program.description || '',
              years: (yearsByProgram.get(byId(program)) || [])
                .map((year) => ({
                  _id: byId(year),
                  name: year.name,
                  description: year.description || '',
                })),
            })),
        })),
    })),
  };
}

function flattenStructure(structure) {
  const records = { colleges: [], departments: [], programs: [], years: [] };
  for (const college of structure.colleges) {
    records.colleges.push(college);
    for (const department of college.departments) {
      records.departments.push(department);
      for (const program of department.programs) {
        records.programs.push(program);
        records.years.push(...program.years);
      }
    }
  }
  return records;
}

function buildSavedRecords(structure, universityId) {
  const saved = {
    colleges: [],
    departments: [],
    programs: [],
    years: [],
    programReferences: [],
  };
  const toId = (record) => record._id
    ? new mongoose.Types.ObjectId(record._id)
    : new mongoose.Types.ObjectId();

  for (const college of structure.colleges) {
    const collegeId = toId(college);
    saved.colleges.push({
      _id: collegeId,
      name: college.name,
      description: college.description,
      university: universityId,
    });

    for (const department of college.departments) {
      const departmentId = toId(department);
      saved.departments.push({
        _id: departmentId,
        name: department.name,
        description: department.description,
        university: universityId,
        college: collegeId,
      });

      for (const program of department.programs) {
        const programId = toId(program);
        saved.programs.push({
          _id: programId,
          name: program.name,
          degree: program.degree,
          duration: program.duration ?? null,
          description: program.description,
          department: departmentId,
        });
        saved.programReferences.push({
          program: programId,
          department: departmentId,
          college: collegeId,
        });

        for (const year of program.years) {
          saved.years.push({
            _id: toId(year),
            name: year.name,
            description: year.description,
            university: universityId,
            college: collegeId,
            department: departmentId,
            program: programId,
          });
        }
      }
    }
  }
  return saved;
}

function formatSavedStructure(university, records) {
  const groupBy = (items, field) => {
    const groups = new Map();
    for (const item of items) {
      const key = String(item[field]);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    }
    return groups;
  };
  const byId = (record) => String(record._id);
  const departmentsByCollege = groupBy(records.departments, 'college');
  const programsByDepartment = groupBy(records.programs, 'department');
  const yearsByProgram = groupBy(records.years, 'program');

  return {
    universityId: byId(university),
    universityName: university.name,
    colleges: records.colleges.map((college) => ({
      _id: byId(college),
      name: college.name,
      description: college.description || '',
      departments: (departmentsByCollege.get(byId(college)) || []).map((department) => ({
        _id: byId(department),
        name: department.name,
        description: department.description || '',
        programs: (programsByDepartment.get(byId(department)) || []).map((program) => ({
          _id: byId(program),
          name: program.name,
          degree: program.degree || '',
          duration: program.duration ?? null,
          description: program.description || '',
          years: (yearsByProgram.get(byId(program)) || []).map((year) => ({
            _id: byId(year),
            name: year.name,
            description: year.description || '',
          })),
        })),
      })),
    })),
  };
}

async function writeBulk(Model, operations, session) {
  if (operations.length) await Model.bulkWrite(operations, { session, ordered: true });
}

async function upsertRecords(Model, records, session) {
  const operations = records.map(({ _id, ...values }) => ({
    updateOne: {
      filter: { _id },
      update: { $set: values },
      upsert: true,
    },
  }));
  await writeBulk(Model, operations, session);
}

function getRemovedRecords(previous, retained) {
  const retainedIds = new Set(retained.map((record) => String(record._id)));
  return previous.filter((record) => !retainedIds.has(String(record._id)));
}

function getRecordsNeedingNameRelease(previous, saved, parentFields = []) {
  const savedById = new Map(saved.map((record) => [String(record._id), record]));
  return previous.filter((record) => {
    const replacement = savedById.get(String(record._id));
    return !replacement
      || record.name !== replacement.name
      || parentFields.some((field) => String(record[field]) !== String(replacement[field]));
  });
}

function getChangedRecords(previous, saved, fields) {
  const previousById = new Map(previous.map((record) => [String(record._id), record]));
  return saved.filter((record) => {
    const oldRecord = previousById.get(String(record._id));
    if (!oldRecord) return true;
    return fields.some((field) => String(oldRecord[field] ?? '') !== String(record[field] ?? ''));
  });
}

function cloneBulkOperations(operations) {
  const cloneValue = (value) => {
    if (Array.isArray(value)) return value.map(cloneValue);
    if (value && typeof value === 'object' && !(value instanceof mongoose.Types.ObjectId)) {
      return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, cloneValue(child)]));
    }
    return value;
  };
  return operations.map(cloneValue);
}

async function clearReferencesToRemovedRecords(removed, previousYears, savedYears, session) {
  const collegeIds = removed.colleges.map(({ _id }) => _id);
  const departmentIds = removed.departments.map(({ _id }) => _id);
  const programIds = removed.programs.map(({ _id }) => _id);

  const removedProgramSet = new Set(programIds.map(String));
  const savedYearNamesByProgram = new Map();
  for (const year of savedYears) {
    const programId = String(year.program);
    if (!savedYearNamesByProgram.has(programId)) savedYearNamesByProgram.set(programId, new Set());
    savedYearNamesByProgram.get(programId).add(year.name);
  }
  const previousYearNamesByProgram = new Map();
  const savedYearsById = new Map(savedYears.map((year) => [String(year._id), year]));
  const userOperations = [];
  const registrationOperations = [];
  for (const year of previousYears) {
    const programId = String(year.program);
    if (!previousYearNamesByProgram.has(programId)) previousYearNamesByProgram.set(programId, new Set());
    previousYearNamesByProgram.get(programId).add(year.name);
    const savedYear = savedYearsById.get(String(year._id));
    if (savedYear
      && String(savedYear.program) === programId
      && savedYear.name !== year.name) {
      const filter = { program: year.program, academicYear: year.name };
      const update = { $set: { academicYear: savedYear.name } };
      userOperations.push({ updateMany: { filter, update } });
      registrationOperations.push({ updateMany: { filter, update } });
    }
  }

  for (const [programId, oldNames] of previousYearNamesByProgram) {
    if (removedProgramSet.has(programId)) continue;
    const remainingNames = savedYearNamesByProgram.get(programId) || new Set();
    const staleNames = [...oldNames].filter((name) => !remainingNames.has(name));
    if (staleNames.length) {
      const filter = { program: programId, academicYear: { $in: staleNames } };
      const update = { $unset: { academicYear: 1 } };
      userOperations.push({ updateMany: { filter, update } });
      registrationOperations.push({ updateMany: { filter, update } });
    }
  }

  if (collegeIds.length) {
    const unset = { college: 1, department: 1, program: 1, academicYear: 1 };
    const filter = { college: { $in: collegeIds } };
    const update = { $unset: unset };
    userOperations.push({ updateMany: { filter, update } });
    registrationOperations.push({ updateMany: { filter, update } });
  }
  const courseOperations = [];
  const materialOperations = [];
  if (departmentIds.length) {
    const unset = { department: 1, program: 1, academicYear: 1 };
    const filter = { department: { $in: departmentIds } };
    userOperations.push({ updateMany: { filter, update: { $unset: unset } } });
    registrationOperations.push({ updateMany: { filter, update: { $unset: unset } } });
    courseOperations.push({
      updateMany: {
        filter: { department: { $in: departmentIds } },
        update: { $unset: { department: 1, program: 1 } },
      },
    });
    materialOperations.push({
      updateMany: {
        filter: { department: { $in: departmentIds } },
        update: { $set: { department: null } },
      },
    });
  }
  if (programIds.length) {
    const unset = { program: 1, academicYear: 1 };
    const filter = { program: { $in: programIds } };
    userOperations.push({ updateMany: { filter, update: { $unset: unset } } });
    registrationOperations.push({ updateMany: { filter, update: { $unset: unset } } });
    courseOperations.push({ updateMany: { filter, update: { $unset: { program: 1 } } } });
  }
  await writeBulk(User, userOperations, session);
  await writeBulk(RegistrationRequest, cloneBulkOperations(registrationOperations), session);
  await writeBulk(Course, courseOperations, session);
  await writeBulk(Material, materialOperations, session);
}

async function getUniversityStructure(request, response, next) {
  if (!mongoose.isValidObjectId(request.params.id)) {
    return response.status(400).json({ message: 'University id is invalid.' });
  }

  try {
    const university = await University.findById(request.params.id).lean();
    if (!university) return response.status(404).json({ message: 'University was not found.' });

    const colleges = await College.find({ university: university._id }).sort({ name: 1 }).lean();
    const collegeIds = colleges.map(({ _id }) => _id);
    const departments = await Department.find({ college: { $in: collegeIds } }).sort({ name: 1 }).lean();
    const departmentIds = departments.map(({ _id }) => _id);
    const programs = await Program.find({ department: { $in: departmentIds } }).sort({ name: 1 }).lean();
    const programIds = programs.map(({ _id }) => _id);
    const academicYears = await AcademicYear.find({ program: { $in: programIds } }).sort({ name: 1 }).lean();
    const courseFilters = [];
    if (departmentIds.length) courseFilters.push({ department: { $in: departmentIds } });
    if (programIds.length) courseFilters.push({ program: { $in: programIds } });
    const courses = courseFilters.length
      ? await Course.find({ $or: courseFilters }).sort({ name: 1 }).lean()
      : [];
    const byId = (record) => String(record._id);

    return response.json({
      structure: {
        ...university,
        colleges: colleges.map((college) => ({
          ...college,
          departments: departments
            .filter((department) => String(department.college) === byId(college))
            .map((department) => {
              const departmentPrograms = programs.filter(
                (program) => String(program.department) === byId(department),
              );
              return {
                ...department,
                programs: departmentPrograms.map((program) => ({
                  ...program,
                  academicYears: academicYears.filter(
                    (academicYear) => String(academicYear.program) === byId(program),
                  ),
                  courses: courses.filter((course) => String(course.program) === byId(program)),
                })),
                courses: courses.filter(
                  (course) => String(course.department) === byId(department) && !course.program,
                ),
              };
            }),
        })),
      },
    });
  } catch (error) {
    return next(error);
  }
}

async function getAcademicStructure(request, response, next) {
  if (!mongoose.isValidObjectId(request.params.id)) {
    return response.status(400).json({ message: 'University id is invalid.' });
  }

  try {
    const structure = await loadAcademicStructure(request.params.id);
    if (!structure) return response.status(404).json({ message: 'University was not found.' });
    return response.json({ structure });
  } catch (error) {
    return next(error);
  }
}

async function replaceAcademicStructure(request, response, next) {
  if (!mongoose.isValidObjectId(request.params.id)) {
    return response.status(400).json({ message: 'University id is invalid.' });
  }
  const validation = validateAcademicStructure(request.body);
  if (validation.error) return response.status(400).json({ message: validation.error });

  const session = await mongoose.startSession();
  let preconditionError = null;
  let savedUniversity = null;
  let savedRecords = null;
  try {
    await session.withTransaction(async () => {
      preconditionError = null;
      savedUniversity = null;
      savedRecords = null;
      const university = await University.findById(request.params.id).session(session).lean();
      if (!university) {
        preconditionError = { status: 404, message: 'University was not found.' };
        return;
      }

      const previous = {
        colleges: await College.find({ university: university._id }).session(session).lean(),
      };
      const previousCollegeIds = previous.colleges.map(({ _id }) => _id);
      previous.departments = await Department.find({ college: { $in: previousCollegeIds } }).session(session).lean();
      const previousDepartmentIds = previous.departments.map(({ _id }) => _id);
      previous.programs = await Program.find({ department: { $in: previousDepartmentIds } }).session(session).lean();
      previous.years = await AcademicYear.find({ university: university._id }).session(session).lean();

      const previousIds = Object.fromEntries(
        Object.entries(previous).map(([type, records]) => [type, new Set(records.map(({ _id }) => String(_id)))]),
      );
      const requested = flattenStructure(validation.value);
      for (const [type, records] of Object.entries(requested)) {
        if (records.some((record) => record._id && !previousIds[type].has(record._id))) {
          preconditionError = {
            status: 400,
            message: `A submitted ${type.slice(0, -1)} does not belong to the selected university.`,
          };
          return;
        }
      }

      const saved = buildSavedRecords(validation.value, university._id);
      savedUniversity = university;
      savedRecords = saved;
      for (const [Model, records] of [
        [College, getRecordsNeedingNameRelease(previous.colleges, saved.colleges)],
        [Department, getRecordsNeedingNameRelease(previous.departments, saved.departments, ['college'])],
        [Program, getRecordsNeedingNameRelease(previous.programs, saved.programs, ['department'])],
        [AcademicYear, getRecordsNeedingNameRelease(previous.years, saved.years, ['program'])],
      ]) {
        await writeBulk(Model, records.map((record) => ({
          updateOne: {
            filter: { _id: record._id },
            update: { $set: { name: `__pending_${record._id}` } },
          },
        })), session);
      }

      await upsertRecords(
        College,
        getChangedRecords(previous.colleges, saved.colleges, ['name', 'description', 'university']),
        session,
      );
      await upsertRecords(
        Department,
        getChangedRecords(previous.departments, saved.departments, ['name', 'description', 'university', 'college']),
        session,
      );
      await upsertRecords(
        Program,
        getChangedRecords(previous.programs, saved.programs, ['name', 'degree', 'duration', 'description', 'department']),
        session,
      );
      await upsertRecords(
        AcademicYear,
        getChangedRecords(previous.years, saved.years, [
          'name', 'description', 'university', 'college', 'department', 'program',
        ]),
        session,
      );

      const previousDepartmentsById = new Map(
        previous.departments.map((department) => [String(department._id), department]),
      );
      const previousProgramsById = new Map(
        previous.programs.map((program) => [String(program._id), program]),
      );
      const referenceOperations = [];
      const courseOperations = [];

      for (const department of saved.departments) {
        const oldDepartment = previousDepartmentsById.get(String(department._id));
        if (oldDepartment && String(oldDepartment.college) !== String(department.college)) {
          referenceOperations.push({
            updateMany: {
              filter: { department: department._id },
              update: { $set: { university: university._id, college: department.college } },
            },
          });
        }
      }
      for (const references of saved.programReferences) {
        const oldProgram = previousProgramsById.get(String(references.program));
        if (oldProgram && String(oldProgram.department) !== String(references.department)) {
          referenceOperations.push({
            updateMany: {
              filter: { program: references.program },
              update: {
                $set: {
                  university: university._id,
                  college: references.college,
                  department: references.department,
                },
              },
            },
          });
          courseOperations.push({
            updateMany: {
              filter: { program: references.program },
              update: { $set: { department: references.department } },
            },
          });
        }
      }
      await writeBulk(User, referenceOperations, session);
      await writeBulk(RegistrationRequest, cloneBulkOperations(referenceOperations), session);
      await writeBulk(Course, courseOperations, session);

      const removed = {
        colleges: getRemovedRecords(previous.colleges, saved.colleges),
        departments: getRemovedRecords(previous.departments, saved.departments),
        programs: getRemovedRecords(previous.programs, saved.programs),
        years: getRemovedRecords(previous.years, saved.years),
      };
      await clearReferencesToRemovedRecords(removed, previous.years, saved.years, session);

      for (const [Model, records] of [
        [AcademicYear, removed.years],
        [Program, removed.programs],
        [Department, removed.departments],
        [College, removed.colleges],
      ]) {
        if (records.length) {
          await Model.deleteMany({ _id: { $in: records.map(({ _id }) => _id) } }).session(session);
        }
      }
    });

    if (preconditionError) {
      return response.status(preconditionError.status).json({ message: preconditionError.message });
    }
    const structure = formatSavedStructure(savedUniversity, savedRecords);
    return response.json({ structure });
  } catch (error) {
    return next(error);
  } finally {
    await session.endSession();
  }
}

module.exports = { getUniversityStructure, getAcademicStructure, replaceAcademicStructure };
