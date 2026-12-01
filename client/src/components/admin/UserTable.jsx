// Purpose: Table of user accounts and administrative actions.
import { useState } from 'react'
import AdminDataTable from './AdminDataTable.jsx'
import Modal from '../common/Modal.jsx'
import { displayValue, formatAdminDate } from './adminData.js'
import { getAvatarUrl } from '../../services/studentService.js'
import useLanguage from '../../hooks/useLanguage.js'

const detailsFields = [
  ['Account ID', '_id'],
  ['First name', 'firstName'],
  ['Middle name', 'middleName'],
  ['Last name', 'lastName'],
  ['Username', 'username'],
  ['Email address', 'email'],
  ['Phone number', 'phone'],
  ['Role', 'role'],
  ['Status', 'status'],
  ['Approval status', 'approvalStatus'],
  ['Active', 'isActive'],
  ['Email verified', 'emailVerified'],
  ['Password change required', 'mustChangePassword'],
  ['University', 'university'],
  ['College', 'college'],
  ['Department', 'department'],
  ['Program', 'program'],
  ['Academic year', 'academicYear'],
  ['Identity ID', 'identityId'],
  ['Student ID', 'studentId'],
  ['Lecturer ID', 'lecturerId'],
  ['About', 'bio'],
  ['Account created', 'createdAt'],
  ['Last updated', 'updatedAt'],
  ['Password last changed', 'passwordChangedAt'],
  ['Activation expires', 'activationExpiresAt'],
]

function detailValue(user, field) {
  const value = user[field]
  if (['createdAt', 'updatedAt', 'passwordChangedAt', 'activationExpiresAt'].includes(field)) {
    return formatAdminDate(value)
  }
  return displayValue(value)
}

function getUserName(user) {
  return displayValue(user.name || [user.firstName, user.middleName, user.lastName].filter(Boolean).join(' '))
}

function UserAvatar({ user, size = 42 }) {
  const name = getUserName(user)
  if (user.profilePhoto) {
    return (
      <img
        alt=""
        className="rounded-circle border flex-shrink-0"
        height={size}
        src={getAvatarUrl(user.profilePhoto)}
        style={{ objectFit: 'cover' }}
        width={size}
      />
    )
  }
  return (
    <span
      aria-hidden="true"
      className="rounded-circle bg-secondary-subtle d-inline-flex align-items-center justify-content-center fw-semibold flex-shrink-0"
      style={{ width: size, height: size }}
    >
      {(name || user.email || '?').trim().slice(0, 1).toUpperCase()}
    </span>
  )
}

function getUserStatus(user) {
  return user.isActive === false ? 'Inactive' : displayValue(user.status || 'Active')
}

function UserTable({ users = [], onRoleChange, onStatusChange, onDelete, currentUserId = '', busyId = '' }) {
  const { t } = useLanguage()
  const [selectedUser, setSelectedUser] = useState(null)
  const columns = [
    {
      key: 'user',
      label: 'User',
      render: (user) => (
        <div className="d-flex align-items-center gap-2">
          <UserAvatar user={user} />
          <div className="min-w-0">
            <div className="fw-semibold text-break">{getUserName(user)}</div>
            <div className="small text-secondary">{displayValue(user.email)}</div>
          </div>
        </div>
      ),
    },
    { key: 'phone', label: 'Phone' },
    { key: 'university', label: 'University', render: (user) => displayValue(user.university) },
    { key: 'college', label: 'College', render: (user) => displayValue(user.college) },
    { key: 'department', label: 'Department', render: (user) => displayValue(user.department) },
    { key: 'program', label: 'Program', render: (user) => displayValue(user.program) },
    { key: 'role', label: 'Role' },
    {
      key: 'status',
      label: 'Status',
      render: (user) => (
        <span className={`badge ${user.isActive === false || user.status === 'suspended' ? 'text-bg-secondary' : 'text-bg-success'}`}>
          {t(getUserStatus(user))}
        </span>
      ),
    },
    {
      key: 'createdAt',
      label: 'Joined',
      render: (user) => user.createdAt ? new Date(user.createdAt).toLocaleDateString() : '—',
    },
  ]

  function renderActions(user) {
    const id = String(user._id ?? user.id ?? '')
    const active = user.isActive !== false && user.status !== 'suspended'
    return (
      <>
        <button className="btn btn-sm btn-outline-primary" onClick={() => setSelectedUser(user)} type="button">
          {t('View details')}
        </button>
        {onRoleChange && (
          <select
            aria-label={`Change role for ${user.email || id}`}
            className="form-select form-select-sm user-role-select"
            disabled={busyId === id}
            onChange={(event) => onRoleChange(user, event.target.value)}
            value={user.role || 'student'}
          >
            {['student', 'lecturer', 'admin'].map((role) => (
              <option key={role} value={role}>{t(role)}</option>
            ))}
          </select>
        )}
        {onStatusChange && (
          <button
            className={`btn btn-sm ${active ? 'btn-outline-danger' : 'btn-outline-success'}`}
            disabled={busyId === id}
            onClick={() => onStatusChange(user, active ? 'suspended' : 'active')}
            type="button"
          >
            {busyId === id ? t('Saving…') : t(active ? 'Suspend' : 'Activate')}
          </button>
        )}
        {onDelete && (
          <button
            className="btn btn-sm btn-danger"
            disabled={busyId === id || id === currentUserId}
            onClick={() => onDelete(user)}
            title={id === currentUserId ? t('You cannot delete your own account.') : undefined}
            type="button"
          >
            {t('Delete')}
          </button>
        )}
      </>
    )
  }

  return (
    <>
      <div className="d-none d-xxl-block">
        <AdminDataTable
          actions={(user) => <div className="user-table-actions">{renderActions(user)}</div>}
          columns={columns}
          emptyMessage="No user accounts found."
          rows={users}
        />
      </div>
      <div className="d-xxl-none user-card-list">
        {users.length === 0 ? (
          <div className="py-5 text-center text-secondary">{t('No user accounts found.')}</div>
        ) : users.map((user) => (
          <article className="card user-mobile-card" key={user._id ?? user.id}>
            <div className="card-body">
              <div className="d-flex align-items-start gap-3">
                <UserAvatar size={48} user={user} />
                <div className="min-w-0 flex-grow-1">
                  <h2 className="h6 mb-1 text-break">{getUserName(user)}</h2>
                  <div className="small text-secondary text-break">{displayValue(user.email)}</div>
                </div>
                <span className={`badge flex-shrink-0 ${user.role === 'admin' ? 'text-bg-primary' : 'text-bg-light'}`}>
                  {t(displayValue(user.role))}
                </span>
              </div>
              <div className="user-mobile-meta">
                <div>
                  <span>{t('Status')}</span>
                  <strong className={user.isActive === false || user.status === 'suspended' ? 'text-secondary' : 'text-success'}>
                    {t(getUserStatus(user))}
                  </strong>
                </div>
                <div>
                  <span>{t('Phone')}</span>
                  <strong className="text-break">{displayValue(user.phone)}</strong>
                </div>
                <div className="user-mobile-meta-wide">
                  <span>{t('University')}</span>
                  <strong className="text-break">{displayValue(user.university)}</strong>
                </div>
                <div className="user-mobile-meta-wide">
                  <span>{t('Department')}</span>
                  <strong className="text-break">{displayValue(user.department)}</strong>
                </div>
              </div>
              <div className="user-card-actions">{renderActions(user)}</div>
            </div>
          </article>
        ))}
      </div>
      <Modal onClose={() => setSelectedUser(null)} open={Boolean(selectedUser)} size="lg" title="User details">
        {selectedUser && (
          <div>
            <div className="d-flex align-items-center gap-3 mb-4">
              <UserAvatar size={72} user={selectedUser} />
              <div className="min-w-0">
                <h3 className="h5 mb-1 text-break">{getUserName(selectedUser)}</h3>
                <div className="text-secondary text-break">{displayValue(selectedUser.email)}</div>
                <div className="small text-secondary">{t('Profile photo')}: {selectedUser.profilePhoto ? t('Available') : t('Not provided')}</div>
              </div>
            </div>
            <dl className="row mb-0">
              {detailsFields.map(([label, field]) => (
                <div className="col-md-6 mb-3" key={field}>
                  <dt className="small text-secondary">{t(label)}</dt>
                  <dd className="mb-0 text-break">{detailValue(selectedUser, field)}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </Modal>
    </>
  )
}

export default UserTable
