// Purpose: Handles authentication and account verification requests.
const crypto = require('crypto');
const mongoose = require('mongoose');
const User = require('../models/User');
const University = require('../models/University');
const College = require('../models/College');
const Department = require('../models/Department');
const Program = require('../models/Program');
const AcademicYear = require('../models/AcademicYear');
const RegistrationRequest = require('../models/RegistrationRequest');
const { saveAndSendOtp } = require('../services/otpService');
const { removeAvatar, uploadAvatar: persistAvatar } = require('../services/avatarService');
const { generateUniqueUsername, normalizeIdentityId } = require('../services/usernameService');
const { generatePassword } = require('../utils/generatePassword');
const { hashPassword, hashSecret, verifyPassword } = require('../utils/password');
const { validatePasswordPolicy } = require('../services/passwordService');
const { signToken } = require('../utils/token');
const {
  isValidEmail,
  validateForgotPassword,
  validateOtpRequest,
  validatePasswordReset,
} = require('../validators/authValidator');

const ACTIVATION_WINDOW_MS = 5 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;

function normalizeEmail(email) {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

function duplicateResponse(code, field, message) {
  return { code, field, message };
}

function duplicateKeyResponse(error, role) {
  const keyPattern = error.keyPattern || {};
  if (keyPattern.email && keyPattern.role) {
    return duplicateResponse(
      'REGISTRATION_ALREADY_EXISTS',
      'email',
      'A registration request for this email and account type already exists.',
    );
  }
  if (keyPattern.email) {
    return duplicateResponse('EMAIL_ALREADY_REGISTERED', 'email', 'An account with this email already exists.');
  }
  if (keyPattern.identityId || keyPattern.role) {
    const identityLabel = role === 'student' ? 'student ID' : 'lecturer ID';
    return duplicateResponse(
      'IDENTITY_ALREADY_REGISTERED',
      'identityId',
      `An account with this ${identityLabel} already exists.`,
    );
  }
  if (keyPattern.username) {
    return duplicateResponse('USERNAME_ALREADY_REGISTERED', 'username', 'The generated username is already in use. Please try again.');
  }
  return duplicateResponse(
    'REGISTRATION_CONFLICT',
    null,
    'An account or registration request already exists for one of the supplied details.',
  );
}

function publicUser(user) {
  const account = user.toObject ? user.toObject() : { ...user };
  delete account.password;
  delete account.otpHash;
  delete account.otpExpiresAt;
  delete account.resetTokenHash;
  delete account.resetTokenExpiresAt;
  return account;
}

async function validateAcademicReferences({
  universityId, collegeId, departmentId, programId, academicYear, level,
}) {
  const [university, college, department, program, academicYearExists] = await Promise.all([
    universityId ? University.findById(universityId).lean() : null,
    collegeId ? College.findById(collegeId).lean() : null,
    departmentId ? Department.findById(departmentId).lean() : null,
    programId ? Program.findById(programId).lean() : null,
    level === 'student' && programId
      ? AcademicYear.exists({ university: universityId, program: programId, name: academicYear })
      : null,
  ]);
  if (!university) {
    throw new Error('The selected university was not found.');
  }

  if (collegeId) {
    if (!college || String(college.university) !== String(university._id)) {
      throw new Error('The selected college does not belong to the selected university.');
    }
  }

  if (departmentId) {
    if (!department || String(department.university || department.college) !== String(university._id)) {
      throw new Error('The selected department does not belong to the selected university.');
    }
    if (collegeId && String(department.college) !== String(collegeId)) {
      throw new Error('The selected department does not belong to the selected college.');
    }
  }

  if (programId) {
    if (!program) {
      throw new Error('The selected program was not found.');
    }
    const programDepartment = department || await Department.findById(program.department).lean();
    if (!programDepartment
      || String(programDepartment.university || programDepartment.college) !== String(university._id)
      || (departmentId && String(program.department) !== String(departmentId))) {
      throw new Error('The selected program does not match the selected academic structure.');
    }
  }

  if (level === 'student' && !collegeId) {
    throw new Error('College is required for student registration.');
  }
  if (level === 'student' && !departmentId) {
    throw new Error('Department is required for student registration.');
  }
  if (level === 'student' && !programId) {
    throw new Error('Program is required for student registration.');
  }
  if (level === 'student' && !academicYearExists) {
    throw new Error('Select an academic year configured for the selected program.');
  }

  return { university, collegeId, departmentId, programId };
}

async function register(request, response, next) {
  try {
    const role = String(request.params.role || '').toLowerCase();
    const payload = request.body || {};
    if (!['student', 'lecturer'].includes(role)) {
      return response.status(400).json({ message: 'Only student and lecturer registrations are supported.' });
    }

    const firstName = String(payload.firstName || '').trim();
    const middleName = String(payload.middleName || '').trim();
    const lastName = String(payload.lastName || '').trim();
    const email = normalizeEmail(payload.email);
    const phone = typeof payload.phone === 'string' ? payload.phone.trim() : '';
    const universityId = String(payload.universityId || payload.university || '').trim();
    const collegeId = String(payload.collegeId || payload.college || '').trim();
    const departmentId = String(payload.departmentId || payload.department || '').trim();
    const programId = String(payload.programId || payload.program || '').trim();
    const academicYear = typeof payload.academicYear === 'string' ? payload.academicYear.trim() : '';
    const identityId = normalizeIdentityId(role === 'student' ? (payload.studentId || payload.identityId || payload.universityId) : (payload.lecturerId || payload.identityId));

    if (!firstName || !lastName || !email || !universityId || !identityId) {
      return response.status(400).json({ message: 'First name, last name, email, university, and identity ID are required.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return response.status(400).json({ message: 'Enter a valid email address.' });
    }
    if (phone && !/^[+]?[(]?[0-9]{1,4}[)]?[-\s0-9]{6,}$/.test(phone)) {
      return response.status(400).json({ message: 'Enter a valid phone number.' });
    }
    if (role === 'student' && (!academicYear || academicYear.length > 50)) {
      return response.status(400).json({ message: 'Academic year is required for student registration.' });
    }
    if (!mongoose.isValidObjectId(universityId)) {
      return response.status(400).json({ message: 'University reference is invalid.' });
    }

    await validateAcademicReferences({
      universityId, collegeId, departmentId, programId, academicYear, level: role,
    });

    const existing = await User.findOne({ $or: [{ email }, { role, identityId }] })
      .select('email role identityId')
      .lean();
    if (existing) {
      if (normalizeEmail(existing.email) === email) {
        return response.status(409).json(duplicateResponse(
          'EMAIL_ALREADY_REGISTERED',
          'email',
          'An account with this email already exists.',
        ));
      }
      const identityLabel = role === 'student' ? 'student ID' : 'lecturer ID';
      return response.status(409).json(duplicateResponse(
        'IDENTITY_ALREADY_REGISTERED',
        'identityId',
        `An account with this ${identityLabel} already exists.`,
      ));
    }

    let registrationRecord = null;
    let createdUser = null;
    const generatedUsername = await generateUniqueUsername({ role, identityId });
    const temporaryPassword = generatePassword(14);
    let profilePhoto = typeof payload.profilePhoto === 'string' ? payload.profilePhoto.trim() : '';
    let uploadedAvatarFilename = '';

    try {
      if (request.file) {
        const uploadedAvatar = await persistAvatar(request.file);
        uploadedAvatarFilename = uploadedAvatar.filename;
        profilePhoto = uploadedAvatar.filename;
      }

      createdUser = await User.create({
        firstName,
        middleName,
        lastName,
        name: `${firstName} ${middleName ? `${middleName} ` : ''}${lastName}`.trim(),
        username: generatedUsername,
        email,
        password: await hashPassword(temporaryPassword),
        role,
        status: 'PENDING_ACTIVATION',
        mustChangePassword: true,
        activationExpiresAt: new Date(Date.now() + ACTIVATION_WINDOW_MS),
        university: universityId,
        college: collegeId || undefined,
        department: departmentId || undefined,
        program: programId || undefined,
        academicYear: role === 'student' ? academicYear : undefined,
        identityId,
        studentId: role === 'student' ? identityId : undefined,
        lecturerId: role === 'lecturer' ? identityId : undefined,
        phone: phone || undefined,
        profilePhoto: profilePhoto || undefined,
        isActive: true,
        emailVerified: false,
      });

      registrationRecord = await RegistrationRequest.create({
        user: createdUser._id,
        firstName,
        middleName,
        lastName,
        email,
        username: generatedUsername,
        role,
        university: universityId,
        college: collegeId || undefined,
        department: departmentId || undefined,
        program: programId || undefined,
        identityId,
        academicYear: role === 'student' ? academicYear : undefined,
        status: 'submitted',
      });

      await saveAndSendOtp(createdUser, 'registration', {
        username: generatedUsername,
        temporaryPassword,
        role,
      });

      return response.status(201).json({
        username: generatedUsername,
        email,
        temporaryPassword,
        activationExpiresAt: createdUser.activationExpiresAt.toISOString(),
        expiresAt: createdUser.activationExpiresAt.toISOString(),
        emailVerified: createdUser.emailVerified,
        status: 'PENDING_ACTIVATION',
        requiresPasswordChange: true,
        emailDeliveryFailed: false,
        message: 'A verification code and activation details were sent to your registered email.',
        registrationId: String(registrationRecord._id),
      });
    } catch (error) {
      if (uploadedAvatarFilename) {
        try {
          await removeAvatar(uploadedAvatarFilename);
        } catch (cleanupError) {
          console.error('Unable to remove profile photo after failed registration:', cleanupError.message);
        }
      }
      if (registrationRecord) await RegistrationRequest.deleteOne({ _id: registrationRecord._id }).catch(() => {});
      if (createdUser) await User.deleteOne({ _id: createdUser._id });
      if (error?.code === 11000) return response.status(409).json(duplicateKeyResponse(error, role));
      throw error;
    }
  } catch (error) {
    return next(error);
  }
}

async function login(request, response, next) {
  try {
    const usernameInput = typeof request.body?.username === 'string' ? request.body.username.trim() : '';
    const emailInput = normalizeEmail(request.body?.email || '');
    const loginKey = usernameInput || emailInput;
    const password = request.body?.password;
    if (!loginKey || typeof password !== 'string') {
      return response.status(400).json({ message: 'Username or email and password are required.' });
    }

    const user = await User.findOne({
      $or: [{ username: loginKey.toLowerCase() }, { email: loginKey.toLowerCase() }],
    }).select('+password');

    if (!user || !(await verifyPassword(password, user.password))) {
      return response.status(401).json({ message: 'Invalid username or password.' });
    }

    if (user.status === 'PENDING_ACTIVATION') {
      if (user.activationExpiresAt && new Date(user.activationExpiresAt).getTime() <= Date.now()) {
        user.status = 'EXPIRED';
        user.isActive = false;
        await user.save();
        return response.status(403).json({ message: 'Your activation window has expired. Contact the administrator or re-register.' });
      }
      return response.json({
        requiresPasswordChange: true,
        username: user.username,
        email: user.email,
        message: 'Change your temporary password to complete activation.',
      });
    }

    if (user.status === 'DISABLED' || user.status === 'EXPIRED' || user.status === 'suspended') {
      return response.status(403).json({ message: 'This account is not active.' });
    }

    if (user.status !== 'ACTIVE') {
      return response.status(403).json({ message: 'Account access is restricted.' });
    }

    const token = signToken({ sub: String(user._id), role: user.role });
    return response.json({ token, user: publicUser(user) });
  } catch (error) {
    return next(error);
  }
}

async function activateAccount(request, response, next) {
  try {
    const usernameInput = typeof request.body?.username === 'string' ? request.body.username.trim() : '';
    const email = normalizeEmail(request.body?.email || '');
    const currentPassword = typeof request.body?.currentPassword === 'string' ? request.body.currentPassword : '';
    const newPassword = typeof request.body?.newPassword === 'string' ? request.body.newPassword : '';
    const confirmPassword = typeof request.body?.confirmPassword === 'string' ? request.body.confirmPassword : '';
    const loginKey = usernameInput || email;

    if (!loginKey || !currentPassword || !newPassword || !confirmPassword) {
      return response.status(400).json({ message: 'Username, current password, and new password are required.' });
    }
    if (newPassword !== confirmPassword) {
      return response.status(400).json({ message: 'The new password and confirmation do not match.' });
    }
    if (newPassword === currentPassword) {
      return response.status(400).json({ message: 'Choose a different password than the temporary one.' });
    }
    const passwordError = validatePasswordPolicy(newPassword);
    if (passwordError) {
      return response.status(400).json({ message: passwordError });
    }

    const user = await User.findOne({
      $or: [{ username: loginKey.toLowerCase() }, { email: loginKey.toLowerCase() }],
    }).select('+password');
    if (!user) {
      return response.status(401).json({ message: 'The account could not be found.' });
    }
    if (user.status !== 'PENDING_ACTIVATION') {
      return response.status(403).json({ message: 'This account is not pending activation.' });
    }
    if (user.activationExpiresAt && new Date(user.activationExpiresAt).getTime() <= Date.now()) {
      user.status = 'EXPIRED';
      user.isActive = false;
      await user.save();
      return response.status(403).json({ message: 'The activation deadline has passed. Please contact support.' });
    }
    if (!user.emailVerified) {
      return response.status(403).json({ message: 'Verify your email address before activating your account.' });
    }
    if (!(await verifyPassword(currentPassword, user.password))) {
      return response.status(401).json({ message: 'The current password is incorrect.' });
    }

    user.password = await hashPassword(newPassword);
    user.status = 'ACTIVE';
    user.isActive = true;
    user.mustChangePassword = false;
    user.activationExpiresAt = null;
    user.passwordChangedAt = new Date();
    await user.save();

    const token = signToken({ sub: String(user._id), role: user.role });
    return response.json({
      token,
      user: publicUser(user),
      message: 'Account activated successfully.',
    });
  } catch (error) {
    return next(error);
  }
}

async function verifyOtp(request, response, next) {
  try {
    const validation = validateOtpRequest(request.body);
    if (validation.error) {
      return response.status(400).json({ message: validation.error });
    }
    const { email, username, otp, purpose } = validation.value;
    const user = await User.findOne(purpose === 'password-reset' ? { username } : { email })
      .select('+otpHash +otpExpiresAt');
    if (!user) {
      return response.status(400).json({ message: 'The verification code is invalid or expired.' });
    }
    if (purpose === 'registration' && (user.status !== 'PENDING_ACTIVATION' || user.emailVerified)) {
      return response.status(400).json({ message: 'The verification code is invalid or expired.' });
    }
    if (purpose === 'password-reset' && (user.status !== 'ACTIVE' || user.isActive === false)) {
      return response.status(400).json({ message: 'The verification code is invalid or expired.' });
    }
    if (user.otpLockedUntil && user.otpLockedUntil > new Date()) {
      return response.status(429).json({ message: 'Too many invalid verification attempts. Request a new code.' });
    }
    if (user.otpPurpose !== purpose || !user.otpHash || !user.otpExpiresAt || user.otpExpiresAt <= new Date()) {
      user.otpHash = undefined;
      user.otpPurpose = undefined;
      user.otpExpiresAt = undefined;
      user.otpAttempts = 0;
      user.otpLockedUntil = null;
      await user.save();
      return response.status(400).json({ message: 'The verification code is invalid or expired.' });
    }
    if (hashSecret(otp) !== user.otpHash) {
      user.otpAttempts = (user.otpAttempts || 0) + 1;
      if (user.otpAttempts >= MAX_OTP_ATTEMPTS) {
        user.otpHash = undefined;
        user.otpPurpose = undefined;
        user.otpExpiresAt = undefined;
        user.otpLockedUntil = new Date(Date.now() + 10 * 60 * 1000);
      }
      await user.save();
      return response.status(400).json({ message: 'The verification code is invalid or expired.' });
    }

    user.otpHash = undefined;
    user.otpPurpose = undefined;
    user.otpExpiresAt = undefined;
    user.otpAttempts = 0;
    user.otpLockedUntil = null;
    if (purpose === 'registration') {
      user.emailVerified = true;
      await user.save();
      return response.json({ email, verified: true, status: user.status });
    }

    const resetToken = crypto.randomBytes(32).toString('hex');
    user.resetTokenHash = hashSecret(resetToken);
    user.resetTokenExpiresAt = new Date(Date.now() + 15 * 60 * 1000);
    await user.save();
    return response.json({ username: user.username, resetToken });
  } catch (error) {
    return next(error);
  }
}

async function forgotPassword(request, response, next) {
  try {
    const validation = validateForgotPassword(request.body);
    if (validation.error) {
      return response.status(400).json({ message: validation.error });
    }
    const { username } = validation.value;
    const user = await User.findOne({ username });
    if (!user || user.status !== 'ACTIVE' || user.isActive === false) {
      return response.json({ message: 'If the account exists, a verification code has been sent.' });
    }
    if (!isValidEmail(user.email)) {
      return response.status(503).json({ message: 'Unable to send verification code. Please try again later.' });
    }
    await saveAndSendOtp(user, 'password-reset');
    return response.json({ message: 'Verification code sent to your registered email address.' });
  } catch (error) {
    return next(error);
  }
}

async function resetPassword(request, response, next) {
  try {
    const validation = validatePasswordReset(request.body);
    if (validation.error) {
      return response.status(400).json({ message: validation.error });
    }
    const { username, resetToken, password } = validation.value;
    const user = await User.findOne({ username }).select('+resetTokenHash +resetTokenExpiresAt');
    if (!user || user.status !== 'ACTIVE' || user.isActive === false
      || !user.resetTokenHash || !user.resetTokenExpiresAt
      || user.resetTokenExpiresAt <= new Date() || hashSecret(resetToken) !== user.resetTokenHash) {
      return response.status(400).json({ message: 'The password reset token is invalid or expired.' });
    }
    user.password = await hashPassword(password);
    user.otpHash = undefined;
    user.otpPurpose = undefined;
    user.otpExpiresAt = undefined;
    user.otpAttempts = 0;
    user.otpLockedUntil = null;
    user.resetTokenHash = undefined;
    user.resetTokenExpiresAt = undefined;
    user.mustChangePassword = false;
    await user.save();
    return response.json({ message: 'Password updated successfully.' });
  } catch (error) {
    return next(error);
  }
}

function logout(_request, response) {
  return response.json({ message: 'Signed out successfully.' });
}

module.exports = { register, login, activateAccount, verifyOtp, forgotPassword, resetPassword, logout };
