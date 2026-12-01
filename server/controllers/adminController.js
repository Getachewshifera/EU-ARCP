// Purpose: Serves administrator dashboards and audit history.
const User = require('../models/User');
const Material = require('../models/Material');
const Group = require('../models/Group');
const RegistrationRequest = require('../models/RegistrationRequest');
const Report = require('../models/Report');
const ActivityLog = require('../models/ActivityLog');
const { generatePassword } = require('../utils/generatePassword');
const { hashPassword } = require('../utils/password');

async function dashboard(_request, response, next) {
  try {
    const [users, students, lecturers, materials, pendingMaterials, groups, registrations, reports] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ role: 'student' }),
      User.countDocuments({ role: 'lecturer' }),
      Material.countDocuments(),
      Material.countDocuments({ status: 'pending' }),
      Group.countDocuments(),
      RegistrationRequest.countDocuments({ status: 'pending' }),
      Report.countDocuments({ status: { $in: ['open', 'reviewing'] } }),
    ]);
    return response.json({
      stats: {
        users,
        students,
        lecturers,
        materials,
        pendingMaterials,
        groups,
        pendingRegistrations: registrations,
        openReports: reports,
      },
    });
  } catch (error) {
    return next(error);
  }
}

async function activityLogs(_request, response, next) {
  try {
    const items = await ActivityLog.find()
      .populate('actor', 'name email')
      .sort({ createdAt: -1 })
      .limit(500)
      .lean();
    return response.json({ items });
  } catch (error) {
    return next(error);
  }
}

async function requestUserPasswordReset(request, response, next) {
  const username = typeof request.body?.username === 'string'
    ? request.body.username.trim().toLowerCase()
    : '';
  if (!username || username.length > 60) {
    return response.status(400).json({ message: 'Enter a valid username.' });
  }

  try {
    const user = await User.findOne({ username });
    if (!user) return response.status(404).json({ message: 'No user was found with that username.' });
    if (user.status !== 'ACTIVE' || user.isActive === false) {
      return response.status(400).json({ message: 'A password cannot be reset for an inactive account.' });
    }

    const temporaryPassword = generatePassword(14);
    user.password = await hashPassword(temporaryPassword);
    user.mustChangePassword = true;
    user.passwordChangedAt = new Date();
    user.otpHash = undefined;
    user.otpPurpose = undefined;
    user.otpExpiresAt = undefined;
    user.otpAttempts = 0;
    user.otpLockedUntil = null;
    user.resetTokenHash = undefined;
    user.resetTokenExpiresAt = undefined;
    await user.save();
    await ActivityLog.create({
      actor: request.user._id,
      action: 'user.password_reset_by_admin',
      entity: 'User',
      entityId: String(user._id),
      metadata: { username: user.username },
      ip: request.ip,
    });
    return response.json({
      message: 'A temporary password was generated. Give it to the user directly and ask them to change it and remember their new password.',
      username: user.username,
      temporaryPassword,
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = { dashboard, activityLogs, requestUserPasswordReset };
