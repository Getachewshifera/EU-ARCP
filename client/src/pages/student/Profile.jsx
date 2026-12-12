import React, { useCallback, useEffect, useRef, useState } from 'react'
import studentService from '../../services/studentService.js'
import { asEntity, getErrorMessage } from '../../components/portal/student/StudentHelpers.js'
import { PageHeader, LoadingState, ErrorState, Notice } from '../../components/portal/student/StudentUi.jsx'
import ProfileAvatar from '../../components/common/ProfileAvatar.jsx'
import useLanguage from '../../hooks/useLanguage.js'

function Initials({ name }) {
  const parts = (name || '').trim().split(/\s+/)
  const letters = parts.length >= 2
    ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
    : (parts[0]?.[0] || '?').toUpperCase()
  return (
    <div style={{
      width: 88, height: 88, borderRadius: '50%',
      background: 'linear-gradient(135deg,#667eea,#764ba2)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontSize: 30, fontWeight: 700, color: '#fff', userSelect: 'none', flexShrink: 0,
    }}>{letters}</div>
  )
}

const fields = [
  ['firstName', 'First name', 'text'],
  ['middleName', 'Middle name', 'text'],
  ['lastName', 'Last name', 'text'],
  ['phone', 'Phone number', 'tel'],
]

function recordId(value) {
  if (value && typeof value === 'object') return value._id || value.id || ''
  return typeof value === 'string' ? value : ''
}

function responseItems(response) {
  const body = response?.data?.data ?? response?.data ?? {}
  return Array.isArray(body) ? body : Array.isArray(body.items) ? body.items : []
}

function profileFrom(response) {
  const result = asEntity(response, ['profile', 'student', 'user'])
  return result.profile || result.student || result.user || result
}

function profileForm(value) {
  return Object.fromEntries([
    ...fields.map(([name]) => [name, value?.[name] ?? '']),
    ['email', value?.email ?? ''],
    ['universityId', recordId(value?.university)],
    ['collegeId', recordId(value?.college)],
    ['departmentId', recordId(value?.department)],
    ['programId', recordId(value?.program)],
    ['academicYear', value?.academicYear ?? ''],
    ['bio', value?.bio ?? ''],
  ])
}

export default function Profile() {
  const { t } = useLanguage()
  const [profile, setProfile] = useState({})
  const [form, setForm] = useState({})
  const [universities, setUniversities] = useState([])
  const [colleges, setColleges] = useState([])
  const [departments, setDepartments] = useState([])
  const [programs, setPrograms] = useState([])
  const [academicYears, setAcademicYears] = useState([])
  const [editing, setEditing] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [photoPreview, setPhotoPreview] = useState('')
  const [photoUploading, setPhotoUploading] = useState(false)
  const photoInputRef = useRef(null)

  const loadProfile = useCallback(async () => {
    try {
      const [profileResponse, universitiesResponse] = await Promise.all([
        studentService.getProfile(),
        studentService.listUniversities(),
      ])
      const result = profileFrom(profileResponse)
      const initialForm = profileForm(result)
      const universityItems = responseItems(universitiesResponse)
      const [collegeItems, departmentItems, programItems, academicYearItems] = await Promise.all([
        initialForm.universityId ? studentService.listColleges(initialForm.universityId).then(responseItems) : [],
        initialForm.collegeId ? studentService.listDepartments(initialForm.collegeId).then(responseItems) : [],
        initialForm.departmentId ? studentService.listPrograms(initialForm.departmentId).then(responseItems) : [],
        initialForm.programId ? studentService.listAcademicYears(initialForm.programId).then(responseItems) : [],
      ])
      setProfile(result)
      setForm(initialForm)
      setUniversities(universityItems)
      setColleges(collegeItems)
      setDepartments(departmentItems)
      setPrograms(programItems)
      setAcademicYears(academicYearItems)
      setPhotoPreview('')
      setError('')
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setLoading(false)
    }
  }, [])
  useEffect(() => {
    const timer = window.setTimeout(loadProfile, 0)
    return () => window.clearTimeout(timer)
  }, [loadProfile])
  useEffect(() => () => {
    if (photoPreview.startsWith('blob:')) URL.revokeObjectURL(photoPreview)
  }, [photoPreview])

  async function handlePhotoChange(e) {
    const file = e.target.files?.[0]
    if (!file) return
    const localUrl = URL.createObjectURL(file)
    setPhotoPreview(localUrl)
    setPhotoUploading(true)
    setError('')
    try {
      const fd = new FormData()
      fd.append('photo', file)
      const res = await studentService.uploadPhoto(fd)
      const updated = res.data?.user
      if (updated) {
        setProfile(updated)
        setPhotoPreview('')
      }
      setNotice(t('Profile photo updated.'))
    } catch (err) {
      setError(getErrorMessage(err, t('Could not upload photo. Use JPEG/PNG/WebP under 5 MB.')))
      setPhotoPreview('')
    } finally {
      setPhotoUploading(false)
      if (photoInputRef.current) photoInputRef.current.value = ''
    }
  }

  const retryProfile = () => {
    setLoading(true)
    loadProfile()
  }

  async function submit(event) {
    event.preventDefault()
    if (!form.firstName?.trim() || !form.lastName?.trim()) {
      setError(t('First name and last name are required.'))
      return
    }
    if (form.firstName.trim().length > 80 || (form.middleName || '').trim().length > 80 || form.lastName.trim().length > 80) {
      setError(t('Names must be 80 characters or fewer.'))
      return
    }
    if ([form.firstName, form.middleName, form.lastName].filter(Boolean).join(' ').length > 160) {
      setError(t('Your full name must be 160 characters or fewer.'))
      return
    }
    if ((form.bio || '').length > 2000) {
      setError(t('About me must be 2000 characters or fewer.'))
      return
    }
    if ((form.phone || '').length > 40) {
      setError(t('Phone number must be 40 characters or fewer.'))
      return
    }
    setSaving(true)
    setError('')
    setNotice('')
    try {
      if (!form.email?.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
        setError(t('Enter a valid email address.'))
        setSaving(false)
        return
      }
      if (!form.universityId || !form.collegeId || !form.departmentId || !form.programId || !form.academicYear) {
        setError(t('Select your university, college, department, program, and academic year.'))
        setSaving(false)
        return
      }
      const editable = {
        ...Object.fromEntries(fields.map(([name]) => [name, form[name] ?? ''])),
        email: form.email.trim(),
        university: form.universityId,
        college: form.collegeId,
        department: form.departmentId,
        program: form.programId,
        academicYear: form.academicYear,
        bio: form.bio ?? '',
      }
      const response = await studentService.updateProfile(editable)
      const result = profileFrom(response)
      setProfile(result)
      setForm(profileForm(result))
      setEditing(false)
      setNotice(t('Your profile has been updated.'))
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSaving(false)
    }
  }

  function cancelEditing() {
    setForm(profileForm(profile))
    setEditing(false)
    setError('')
    setNotice('')
  }

  async function updateAcademicField(name, value) {
    setError('')
    try {
      if (name === 'universityId') {
        setForm((current) => ({ ...current, universityId: value, collegeId: '', departmentId: '', programId: '', academicYear: '' }))
        setColleges([])
        setDepartments([])
        setPrograms([])
        setAcademicYears([])
        if (value) setColleges(responseItems(await studentService.listColleges(value)))
      } else if (name === 'collegeId') {
        setForm((current) => ({ ...current, collegeId: value, departmentId: '', programId: '', academicYear: '' }))
        setDepartments([])
        setPrograms([])
        setAcademicYears([])
        if (value) setDepartments(responseItems(await studentService.listDepartments(value)))
      } else if (name === 'departmentId') {
        setForm((current) => ({ ...current, departmentId: value, programId: '', academicYear: '' }))
        setPrograms([])
        setAcademicYears([])
        if (value) setPrograms(responseItems(await studentService.listPrograms(value)))
      } else if (name === 'programId') {
        setForm((current) => ({ ...current, programId: value, academicYear: '' }))
        setAcademicYears([])
        if (value) setAcademicYears(responseItems(await studentService.listAcademicYears(value)))
      } else {
        setForm((current) => ({ ...current, [name]: value }))
      }
    } catch (requestError) {
      setError(getErrorMessage(requestError, t('Unable to load the academic options.')))
    }
  }

  return (
    <main className="container py-4">
      <PageHeader
        title="My profile"
        description="Review your academic details and manage your contact information."
        actions={!loading && !editing && (
          <button className="btn btn-primary" onClick={() => { setEditing(true); setNotice(''); setError('') }} type="button">
            {t('Edit profile')}
          </button>
        )}
      />
      {loading ? <LoadingState label="Loading profile…" /> : (
        <>
          {error && <ErrorState message={t(error)} onRetry={retryProfile} />}
          <Notice>{t(notice)}</Notice>
          <form className="card shadow-sm" onSubmit={submit}>
            <div className="card-body">
              {/* Profile photo */}
              <div className="d-flex align-items-center gap-3 mb-4 pb-3" style={{ borderBottom: '1px solid var(--bs-border-color,#dee2e6)' }}>
                <div style={{ position: 'relative', display: 'inline-block' }}>
                  {photoPreview
                    ? <img src={photoPreview} alt={t('Profile')} style={{ width: 88, height: 88, borderRadius: '50%', objectFit: 'cover', border: '3px solid var(--bs-primary,#0d6efd)', display: 'block' }} />
                    : <ProfileAvatar
                      alt={t('Profile')}
                      className="rounded-circle"
                      height={88}
                      profilePhoto={profile.profilePhoto}
                      style={{ width: 88, height: 88, objectFit: 'cover', border: '3px solid var(--bs-primary,#0d6efd)', display: 'block' }}
                      userId={profile._id || profile.id}
                      width={88}
                      fallback={<Initials name={[profile.firstName, profile.middleName].filter(Boolean).join(' ') || profile.name || ''} />}
                    />}
                  <button type="button" title={t('Change photo')} disabled={photoUploading} onClick={() => photoInputRef.current?.click()}
                    style={{ position: 'absolute', bottom: 2, right: 2, width: 28, height: 28, borderRadius: '50%', background: 'var(--bs-primary,#0d6efd)', border: '2px solid #fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', padding: 0 }}>
                    {photoUploading
                      ? <span className="spinner-border spinner-border-sm text-white" role="status" aria-label={t('Uploading photo')} style={{ width: 13, height: 13, borderWidth: 2 }} />
                      : <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" /><circle cx="12" cy="13" r="4" /></svg>}
                  </button>
                  <input ref={photoInputRef} type="file" accept="image/jpeg,image/png,image/webp" style={{ display: 'none' }} onChange={handlePhotoChange} />
                </div>
                <div>
                  <div className="fw-semibold">{[profile.firstName, profile.middleName].filter(Boolean).join(' ') || profile.name || t('Your Name')}</div>
                  <div className="text-secondary small text-capitalize">{t(profile.role || 'Student')}</div>
                  <div className="text-secondary" style={{ fontSize: '0.75rem', marginTop: 2 }}>{t('Click the camera to update photo')}</div>
                </div>
              </div>

              <div className="row g-3">
                {[
                  ['studentId', 'Student ID', profile.studentId],
                  ['username', 'Username', profile.username],
                ].map(([name, label, value]) => (
                  <div className="col-12 col-md-6" key={name}>
                    <label className="form-label" htmlFor={`profile-${name}`}>{t(label)}</label>
                    <input id={`profile-${name}`} className="form-control" readOnly value={value || t('Not provided')} />
                  </div>
                ))}
                {[
                  ['universityId', 'University', universities],
                  ['collegeId', 'College', colleges],
                  ['departmentId', 'Department', departments],
                  ['programId', 'Program', programs],
                ].map(([name, label, items]) => (
                  <div className="col-12 col-md-6" key={name}>
                    <label className="form-label" htmlFor={`profile-${name}`}>{t(label)}{editing ? ' *' : ''}</label>
                    <select
                      className="form-select"
                      disabled={!editing || saving || (name !== 'universityId' && !form[{ collegeId: 'universityId', departmentId: 'collegeId', programId: 'departmentId' }[name]])}
                      id={`profile-${name}`}
                      required={editing}
                      value={form[name] ?? ''}
                      onChange={(event) => updateAcademicField(name, event.target.value)}
                    >
                      <option value="">{t('Select')} {t(label).toLowerCase()}</option>
                      {items.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}
                    </select>
                  </div>
                ))}
                {fields.map(([name, label, type]) => (
                  <div className="col-12 col-md-6" key={name}>
                    <label className="form-label" htmlFor={`profile-${name}`}>
                      {t(label)}{editing && ['firstName', 'lastName'].includes(name) ? ' *' : ''}
                    </label>
                    <input id={`profile-${name}`} className="form-control" type={type} name={name}
                      required={editing && ['firstName', 'lastName'].includes(name)} maxLength={name === 'phone' ? 40 : 80} disabled={!editing || saving}
                      value={form[name] ?? ''} onChange={(event) => setForm({ ...form, [name]: event.target.value })} />
                  </div>
                ))}
                <div className="col-12 col-md-6">
                  <label className="form-label" htmlFor="profile-email">{t('Email address')} *</label>
                  <input id="profile-email" className="form-control" type="email" required maxLength="254" disabled={!editing || saving} value={form.email ?? ''}
                    onChange={(event) => setForm({ ...form, email: event.target.value })} />
                </div>
                <div className="col-12 col-md-6">
                  <label className="form-label" htmlFor="profile-academicYear">{t('Academic year')} *</label>
                  <select id="profile-academicYear" className="form-select" required disabled={!editing || saving || !form.programId}
                    value={form.academicYear ?? ''} onChange={(event) => setForm({ ...form, academicYear: event.target.value })}>
                    <option value="">{t('Select academic year')}</option>
                    {academicYears.map((year) => <option key={year._id} value={year.name}>{year.name}</option>)}
                    {form.academicYear && !academicYears.some((year) => year.name === form.academicYear)
                      && <option value={form.academicYear}>{form.academicYear}</option>}
                  </select>
                </div>
                <div className="col-12">
                  <label className="form-label" htmlFor="profile-bio">{t('About me')}</label>
                  <textarea id="profile-bio" className="form-control" name="bio" rows="4" maxLength="2000" disabled={!editing || saving} value={form.bio ?? ''}
                    onChange={(event) => setForm({ ...form, bio: event.target.value })} />
                </div>
              </div>
            </div>
            {editing && <div className="card-footer bg-body d-flex justify-content-end gap-2">
              <button className="btn btn-outline-secondary" onClick={cancelEditing} disabled={saving} type="button">{t('Cancel')}</button>
              <button className="btn btn-primary" type="submit" disabled={saving}>{t(saving ? 'Saving…' : 'Save changes')}</button>
            </div>}
          </form>
          {profile && Object.keys(profile).length === 0 && <p className="small text-body-secondary mt-3 mb-0">{t('No profile details were returned. You can add your information above.')}</p>}
        </>
      )}
    </main>
  )
}
