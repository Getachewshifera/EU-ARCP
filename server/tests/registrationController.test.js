const assert = require('node:assert/strict');
const { test } = require('node:test');
const User = require('../models/User');
const University = require('../models/University');
const College = require('../models/College');
const Department = require('../models/Department');
const Program = require('../models/Program');
const AcademicYear = require('../models/AcademicYear');
const RegistrationRequest = require('../models/RegistrationRequest');
const otpService = require('../services/otpService');
const avatarService = require('../services/avatarService');

const originalSaveAndSendOtp = otpService.saveAndSendOtp;
otpService.saveAndSendOtp = async () => {};
const originalUploadAvatar = avatarService.uploadAvatar;
avatarService.uploadAvatar = async (file, userId) => {
  assert.ok(Buffer.isBuffer(file.buffer));
  const filename = '3b241101-e2bb-4255-8caf-4136c566a962.png';
  return {
    filename,
    storagePath: `avatars/${userId}/${filename}`,
    mimeType: 'image/png',
  };
};
const { register } = require('../controllers/authController');
otpService.saveAndSendOtp = originalSaveAndSendOtp;
avatarService.uploadAvatar = originalUploadAvatar;

const ids = {
  university: '507f1f77bcf86cd799439011',
  college: '507f1f77bcf86cd799439012',
  department: '507f1f77bcf86cd799439013',
  program: '507f1f77bcf86cd799439014',
  user: '507f1f77bcf86cd799439015',
  registration: '507f1f77bcf86cd799439016',
};

function createResponse() {
  return {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.payload = payload;
      return this;
    },
  };
}

function mockReferenceQueries(t) {
  t.mock.method(University, 'findById', () => ({
    lean: async () => ({ _id: ids.university }),
  }));
  t.mock.method(College, 'findById', () => ({
    lean: async () => ({ _id: ids.college, university: ids.university }),
  }));
  t.mock.method(Department, 'findById', () => ({
    lean: async () => ({
      _id: ids.department,
      university: ids.university,
      college: ids.college,
    }),
  }));
  t.mock.method(Program, 'findById', () => ({
    lean: async () => ({ _id: ids.program, department: ids.department }),
  }));
  t.mock.method(AcademicYear, 'exists', async () => ({ _id: ids.program }));
}

function mockRegistrationRequest(existing) {
  return {
    params: { role: 'student' },
    body: {
      firstName: 'Test',
      lastName: 'Student',
      email: 'new.student@example.com',
      universityId: ids.university,
      collegeId: ids.college,
      departmentId: ids.department,
      programId: ids.program,
      academicYear: '2026/27',
      identityId: 'STUDENT-2026',
    },
    existing,
  };
}

function mockExistingUserQuery(t, existing) {
  t.mock.method(User, 'findOne', () => ({
    select() {
      return this;
    },
    lean: async () => existing,
  }));
  t.mock.method(User, 'exists', async () => null);
}

async function invokeRegister(request) {
  const response = createResponse();
  let error;
  await register(request, response, (caught) => { error = caught; });
  return { response, error };
}

test('new student registration returns activation details after all required records are created', async (t) => {
  mockReferenceQueries(t);
  mockExistingUserQuery(t, null);
  let createdUserDetails;
  t.mock.method(User, 'create', async (details) => {
    createdUserDetails = details;
    return {
      ...details,
      activationExpiresAt: new Date(Date.now() + 60_000),
    };
  });
  t.mock.method(RegistrationRequest, 'create', async () => ({ _id: ids.registration }));
  const request = mockRegistrationRequest();
  request.file = {
    originalname: 'profile.png',
    mimetype: 'image/png',
    buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  };

  const result = await invokeRegister(request);

  assert.equal(result.error, undefined);
  assert.equal(result.response.statusCode, 201);
  assert.equal(result.response.payload.status, 'PENDING_ACTIVATION');
  assert.equal(result.response.payload.email, 'new.student@example.com');
  assert.equal(result.response.payload.registrationId, ids.registration);
  assert.equal(typeof result.response.payload.temporaryPassword, 'string');
  assert.equal(createdUserDetails.profilePhoto, `avatars/${createdUserDetails._id}/3b241101-e2bb-4255-8caf-4136c566a962.png`);
});

test('new lecturer registration stores an uploaded photo under the lecturer user ID', async (t) => {
  mockReferenceQueries(t);
  mockExistingUserQuery(t, null);
  let createdUserDetails;
  t.mock.method(User, 'create', async (details) => {
    createdUserDetails = details;
    return {
      ...details,
      activationExpiresAt: new Date(Date.now() + 60_000),
    };
  });
  t.mock.method(RegistrationRequest, 'create', async () => ({ _id: ids.registration }));
  const request = mockRegistrationRequest();
  request.params.role = 'lecturer';
  request.body.email = 'new.lecturer@example.com';
  request.file = {
    originalname: 'profile.png',
    mimetype: 'image/png',
    buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  };

  const result = await invokeRegister(request);

  assert.equal(result.error, undefined);
  assert.equal(result.response.statusCode, 201);
  assert.equal(createdUserDetails.role, 'lecturer');
  assert.equal(createdUserDetails.profilePhoto, `avatars/${createdUserDetails._id}/3b241101-e2bb-4255-8caf-4136c566a962.png`);
});

test('duplicate student email returns an explicit 409 conflict', async (t) => {
  mockReferenceQueries(t);
  mockExistingUserQuery(t, {
    email: 'new.student@example.com',
    role: 'student',
    identityId: 'OTHER-STUDENT',
  });

  const result = await invokeRegister(mockRegistrationRequest());

  assert.equal(result.error, undefined);
  assert.equal(result.response.statusCode, 409);
  assert.equal(result.response.payload.code, 'EMAIL_ALREADY_REGISTERED');
  assert.equal(result.response.payload.field, 'email');
  assert.match(result.response.payload.message, /email already exists/i);
});

test('duplicate student ID returns an explicit 409 conflict', async (t) => {
  mockReferenceQueries(t);
  mockExistingUserQuery(t, {
    email: 'another.student@example.com',
    role: 'student',
    identityId: 'STUDENT2026',
  });

  const result = await invokeRegister(mockRegistrationRequest());

  assert.equal(result.error, undefined);
  assert.equal(result.response.statusCode, 409);
  assert.equal(result.response.payload.code, 'IDENTITY_ALREADY_REGISTERED');
  assert.equal(result.response.payload.field, 'identityId');
  assert.match(result.response.payload.message, /student ID already exists/i);
});

test('duplicate registration-request index returns a specific 409 conflict', async (t) => {
  mockReferenceQueries(t);
  mockExistingUserQuery(t, null);
  t.mock.method(User, 'create', async () => ({
    _id: ids.user,
    activationExpiresAt: new Date(Date.now() + 60_000),
  }));
  t.mock.method(RegistrationRequest, 'create', async () => {
    const error = new Error('Duplicate registration request');
    error.code = 11000;
    error.keyPattern = { email: 1, role: 1 };
    throw error;
  });
  t.mock.method(User, 'deleteOne', async () => ({ deletedCount: 1 }));

  const result = await invokeRegister(mockRegistrationRequest());

  assert.equal(result.error, undefined);
  assert.equal(result.response.statusCode, 409);
  assert.equal(result.response.payload.code, 'REGISTRATION_ALREADY_EXISTS');
  assert.equal(result.response.payload.field, 'email');
  assert.match(result.response.payload.message, /registration request/i);
});
