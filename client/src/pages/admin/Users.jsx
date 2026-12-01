// Purpose: Manage platform user accounts.
import { useMemo, useState } from 'react'
import ConfirmDialog from '../../components/common/ConfirmDialog.jsx'
import AdminListPage from '../../components/admin/AdminListPage.jsx'
import UserTable from '../../components/admin/UserTable.jsx'
import useAdminRecords from '../../hooks/useAdminRecords.js'
import adminService from '../../services/adminService.js'
import { displayValue } from '../../components/admin/adminData.js'
import useAuth from '../../hooks/useAuth.js'
import useLanguage from '../../hooks/useLanguage.js'

function Users() {
  const { t } = useLanguage()
  const { records, loading, busyId, error, reload, runAction } = useAdminRecords(adminService.getUsers)
  const { user: currentUser } = useAuth()
  const [query, setQuery] = useState('')
  const [role, setRole] = useState('')
  const [status, setStatus] = useState('')
  const [deleteTarget, setDeleteTarget] = useState(null)

  const filteredUsers = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase()

    return records.filter((user) => {
      const name = user.name || [user.firstName, user.lastName].filter(Boolean).join(' ')
      const matchesQuery = !normalizedQuery
        || `${displayValue(name)} ${displayValue(user.email)} ${displayValue(user.phone)} ${displayValue(user.username)}`
          .toLowerCase().includes(normalizedQuery)
      const matchesRole = !role || user.role === role
      const matchesStatus = !status || (status === 'active'
        ? user.isActive !== false && user.status !== 'suspended'
        : user.isActive === false || user.status === 'suspended')
      return matchesQuery && matchesRole && matchesStatus
    })
  }, [query, records, role, status])

  function changeRole(user, nextRole) {
    if (user.role === nextRole) return
    const id = user._id ?? user.id
    runAction(id, () => adminService.updateUser(id, { role: nextRole }))
  }

  function changeStatus(user, nextStatus) {
    const id = user._id ?? user.id
    runAction(id, () => adminService.updateUser(id, { status: nextStatus }))
  }

  async function deleteUser() {
    const id = deleteTarget?._id ?? deleteTarget?.id
    if (!id) return
    const deleted = await runAction(id, () => adminService.deleteUser(id))
    if (deleted) setDeleteTarget(null)
  }

  return (
    <AdminListPage
      description="Review complete user profiles, assign roles, manage access, and delete accounts."
      emptyMessage="No user accounts match these filters."
      loading={loading}
      onRefresh={reload}
      records={filteredUsers}
      title="Users"
      toolbar={(
        <div className="users-toolbar">
          <span className="fw-semibold">{filteredUsers.length} users</span>
          <div className="row g-2 flex-grow-1 justify-content-xl-end">
            <div className="col-12 col-sm-6 col-xl-5">
              <input
                aria-label={t('Search users')}
                className="form-control h-100"
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t('Search name, email, phone or username')}
                type="search"
                value={query}
              />
            </div>
            <div className="col-6 col-sm-3 col-xl-2">
              <select aria-label={t('Filter by role')} className="form-select h-100" onChange={(event) => setRole(event.target.value)} value={role}>
                <option value="">{t('All roles')}</option>
                <option value="student">{t('Student')}</option>
                <option value="lecturer">{t('Lecturer')}</option>
                <option value="admin">{t('Admin')}</option>
              </select>
            </div>
            <div className="col-6 col-sm-3 col-xl-2">
              <select aria-label={t('Filter by status')} className="form-select h-100" onChange={(event) => setStatus(event.target.value)} value={status}>
                <option value="">{t('All statuses')}</option>
                <option value="active">{t('Active')}</option>
                <option value="suspended">{t('Suspended')}</option>
              </select>
            </div>
          </div>
        </div>
      )}
      error={error}
    >
      <UserTable
        busyId={busyId}
        currentUserId={String(currentUser?._id ?? currentUser?.id ?? '')}
        onDelete={setDeleteTarget}
        onRoleChange={changeRole}
        onStatusChange={changeStatus}
        users={filteredUsers}
      />
      <ConfirmDialog
        confirmLabel={t('Delete user')}
        destructive
        loading={Boolean(deleteTarget && busyId === String(deleteTarget._id ?? deleteTarget.id))}
        message={`Permanently delete ${displayValue(deleteTarget?.name || deleteTarget?.email)} and their account data? This also removes their uploaded materials, messages, and groups. This action cannot be undone.`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={deleteUser}
        open={Boolean(deleteTarget)}
        title={t('Delete user')}
      />
    </AdminListPage>
  )
}

export default Users
