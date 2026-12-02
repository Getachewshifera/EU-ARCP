// Purpose: Public account registration page.
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import AuthPage from '../../components/auth/AuthPage.jsx'
import adminService from '../../services/adminService.js'
import authService from '../../services/authService.js'
import useLanguage from '../../hooks/useLanguage.js'

const initialForm = {
  role: 'student',
  firstName: '',
  middleName: '',
  lastName: '',
  universityId: '',
  collegeId: '',
  departmentId: '',
  programId: '',
  academicYear: '',
  identityId: '',
  email: '',
  phone: '',
  profilePhoto: null,
}

function responseItems(response) {
  return Array.isArray(response.data?.items) ? response.data.items : []
}

function Register() {
  const { t } = useLanguage()
  const [form, setForm] = useState(initialForm)
  const [universities, setUniversities] = useState([])
  const [colleges, setColleges] = useState([])
  const [departments, setDepartments] = useState([])
  const [programs, setPrograms] = useState([])
  const [academicYears, setAcademicYears] = useState([])
  const [loading, setLoading] = useState({
    universities: true,
    colleges: false,
    departments: false,
    programs: false,
    academicYears: false,
  })
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const navigate = useNavigate()

  useEffect(() => {
    let ignore = false
    adminService.listResource('universities', { limit: 500 })
      .then((response) => {
        if (!ignore) setUniversities(responseItems(response))
      })
      .catch((requestError) => {
        if (!ignore) setError(requestError.response?.data?.message || requestError.message || t('Unable to load universities.'))
      })
      .finally(() => {
        if (!ignore) setLoading((current) => ({ ...current, universities: false }))
      })
    return () => { ignore = true }
  }, [t])

  useEffect(() => {
    if (!form.universityId) return undefined
    let ignore = false
    adminService.listResource('colleges', { university: form.universityId, limit: 500 })
      .then((response) => {
        if (!ignore) setColleges(responseItems(response))
      })
      .catch((requestError) => {
        if (!ignore) {
          setColleges([])
          setError(requestError.response?.data?.message || requestError.message || t('Unable to load colleges.'))
        }
      })
      .finally(() => {
        if (!ignore) setLoading((current) => ({ ...current, colleges: false }))
      })
    return () => { ignore = true }
  }, [form.universityId, t])

  useEffect(() => {
    if (!form.collegeId) return undefined
    let ignore = false
    adminService.listResource('departments', { college: form.collegeId, limit: 500 })
      .then((response) => {
        if (!ignore) setDepartments(responseItems(response))
      })
      .catch((requestError) => {
        if (!ignore) {
          setDepartments([])
          setError(requestError.response?.data?.message || requestError.message || t('Unable to load departments.'))
        }
      })
      .finally(() => {
        if (!ignore) setLoading((current) => ({ ...current, departments: false }))
      })
    return () => { ignore = true }
  }, [form.collegeId, t])

  useEffect(() => {
    if (!form.departmentId) return undefined
    let ignore = false
    adminService.listResource('programs', { department: form.departmentId, limit: 500 })
      .then((response) => {
        if (!ignore) setPrograms(responseItems(response))
      })
      .catch((requestError) => {
        if (!ignore) {
          setPrograms([])
          setError(requestError.response?.data?.message || requestError.message || t('Unable to load programs.'))
        }
      })
      .finally(() => {
        if (!ignore) setLoading((current) => ({ ...current, programs: false }))
      })
    return () => { ignore = true }
  }, [form.departmentId, t])

  useEffect(() => {
    if (!form.programId || form.role !== 'student') return undefined
    let ignore = false
    adminService.listResource('academicYears', { program: form.programId, limit: 500 })
      .then((response) => {
        if (!ignore) setAcademicYears(responseItems(response))
      })
      .catch((requestError) => {
        if (!ignore) {
          setAcademicYears([])
          setError(requestError.response?.data?.message || requestError.message || t('Unable to load academic years.'))
        }
      })
      .finally(() => {
        if (!ignore) setLoading((current) => ({ ...current, academicYears: false }))
      })
    return () => { ignore = true }
  }, [form.programId, form.role, t])

  function update(event) {
    const { name, value, files } = event.target
    setForm((current) => ({
      ...current,
      [name]: files ? files[0] : value,
    }))
  }

  function selectUniversity(value) {
    setColleges([])
    setDepartments([])
    setPrograms([])
    setAcademicYears([])
    setLoading((current) => ({
      ...current,
      colleges: Boolean(value),
      departments: false,
      programs: false,
      academicYears: false,
    }))
    setForm((current) => ({
      ...current,
      universityId: value,
      collegeId: '',
      departmentId: '',
      programId: '',
      academicYear: '',
    }))
  }

  function selectCollege(value) {
    setDepartments([])
    setPrograms([])
    setAcademicYears([])
    setLoading((current) => ({
      ...current,
      colleges: false,
      departments: Boolean(value),
      programs: false,
      academicYears: false,
    }))
    setForm((current) => ({
      ...current,
      collegeId: value,
      departmentId: '',
      programId: '',
      academicYear: '',
    }))
  }

  function selectDepartment(value) {
    setPrograms([])
    setAcademicYears([])
    setLoading((current) => ({
      ...current,
      colleges: false,
      departments: false,
      programs: Boolean(value),
      academicYears: false,
    }))
    setForm((current) => ({
      ...current,
      departmentId: value,
      programId: '',
      academicYear: '',
    }))
  }

  function selectProgram(value) {
    setAcademicYears([])
    setLoading((current) => ({
      ...current,
      colleges: false,
      departments: false,
      programs: false,
      academicYears: Boolean(value) && form.role === 'student',
    }))
    setForm((current) => ({ ...current, programId: value, academicYear: '' }))
  }

  async function submit(event) {
    event.preventDefault()
    if (submitting) return
    setError('')
    setNotice('')

    const isStudent = form.role === 'student'
    const requiredFields = [
      form.firstName,
      form.middleName,
      form.lastName,
      form.universityId,
      form.collegeId,
      form.departmentId,
      form.identityId,
      form.email,
      form.profilePhoto,
    ]
    if (isStudent) requiredFields.push(form.programId, form.academicYear)

    if (requiredFields.some((value) => value === null || value === undefined || (typeof value === 'string' && value.trim() === ''))) {
      setError(t('Please complete all required fields before submitting your registration.'))
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
      setError(t('Enter a valid email address.'))
      return
    }
    if (form.phone && !/^[+]?[(]?[0-9]{1,4}[)]?[-\s0-9]{6,}$/.test(form.phone)) {
      setError(t('Enter a valid phone number.'))
      return
    }

    setSubmitting(true)
    try {
      const payload = new FormData()
      payload.append('firstName', form.firstName)
      payload.append('middleName', form.middleName)
      payload.append('lastName', form.lastName)
      payload.append('universityId', form.universityId)
      payload.append('collegeId', form.collegeId)
      payload.append('departmentId', form.departmentId)
      if (form.programId) payload.append('programId', form.programId)
      payload.append('identityId', form.identityId)
      payload.append('email', form.email)
      if (form.phone) payload.append('phone', form.phone)
      if (isStudent) payload.append('academicYear', form.academicYear)
      payload.append('profilePhoto', form.profilePhoto)

      const register = form.role === 'lecturer' ? authService.registerLecturer : authService.registerStudent
      const response = await register(payload)
      const data = response.data?.data ?? response.data ?? {}
      const email = data.email || form.email
      if (data.username && data.temporaryPassword) {
        navigate('/activate', {
          state: {
            username: data.username,
            email,
            temporaryPassword: data.temporaryPassword,
            expiresAt: data.activationExpiresAt || data.expiresAt,
            emailDeliveryFailed: Boolean(data.emailDeliveryFailed),
          },
        })
        return
      }
      setNotice(t(data.message || 'Registration submitted successfully. You can sign in after your account is approved.'))
    } catch (requestError) {
      setError(t(requestError.response?.data?.message || requestError.message || 'Unable to submit registration.'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthPage description="Create an account to collaborate with your academic community." title="Create your account">
      {error && <div className="alert alert-danger" role="alert">{error}</div>}
      {notice && <div className="alert alert-success" role="status">{notice}</div>}
      <form className="vstack gap-3" onSubmit={submit}>
        <div>
          <label className="form-label" htmlFor="register-role">{t('Account type')}</label>
          <select className="form-select" disabled={submitting} id="register-role" name="role" onChange={(event) => {
            const role = event.target.value
            setForm({ ...initialForm, role })
            setColleges([])
            setDepartments([])
            setPrograms([])
            setAcademicYears([])
          }} value={form.role}>
            <option value="student">{t('Student')}</option>
            <option value="lecturer">{t('Lecturer')}</option>
          </select>
        </div>

        <div className="row g-3">
          {['firstName', 'middleName', 'lastName'].map((name) => (
            <div className="col-sm-4" key={name}>
              <label className="form-label" htmlFor={`register-${name}`}>{t(name === 'firstName' ? 'First name' : name === 'middleName' ? 'Middle name' : 'Last name')}</label>
              <input
                autoComplete={name === 'firstName' ? 'given-name' : name === 'middleName' ? 'additional-name' : 'family-name'}
                className="form-control"
                disabled={submitting}
                id={`register-${name}`}
                name={name}
                onChange={update}
                required
                value={form[name]}
              />
            </div>
          ))}
        </div>

        <div>
          <label className="form-label" htmlFor="register-university">{t('University')}</label>
          <select className="form-select" disabled={submitting || loading.universities} id="register-university" name="universityId" onChange={(event) => selectUniversity(event.target.value)} required value={form.universityId}>
            <option value="">{t('Select your university')}</option>
            {universities.map((university) => <option key={university._id} value={university._id}>{university.name}</option>)}
          </select>
        </div>

        <div>
          <label className="form-label" htmlFor="register-college">{t('College or school')}</label>
          <select className="form-select" disabled={submitting || loading.colleges || !form.universityId} id="register-college" name="collegeId" onChange={(event) => selectCollege(event.target.value)} required value={form.collegeId}>
            <option value="">{t('Select your college')}</option>
            {colleges.map((college) => <option key={college._id} value={college._id}>{college.name}</option>)}
          </select>
        </div>

        <div>
          <label className="form-label" htmlFor="register-department">{t('Department')}</label>
          <select className="form-select" disabled={submitting || loading.departments || !form.collegeId} id="register-department" name="departmentId" onChange={(event) => selectDepartment(event.target.value)} required value={form.departmentId}>
            <option value="">{t('Select your department')}</option>
            {departments.map((department) => <option key={department._id} value={department._id}>{department.name}</option>)}
          </select>
        </div>

        <div>
          <label className="form-label" htmlFor="register-program">{t('Program')}{form.role === 'student' ? ' *' : ''}</label>
          <select className="form-select" disabled={submitting || loading.programs || !form.departmentId} id="register-program" name="programId" onChange={(event) => selectProgram(event.target.value)} required={form.role === 'student'} value={form.programId}>
            <option value="">{t('Select your program')}</option>
            {programs.map((program) => <option key={program._id} value={program._id}>{program.name}</option>)}
          </select>
        </div>

        {form.role === 'student' && (
          <div>
            <label className="form-label" htmlFor="register-academic-year">{t('Academic year or current study year')}</label>
            <select className="form-select" disabled={submitting || loading.academicYears || !form.programId} id="register-academic-year" name="academicYear" onChange={update} required value={form.academicYear}>
              <option value="">{t('Select academic year')}</option>
              {academicYears.map((year) => <option key={year._id} value={year.name}>{year.name}</option>)}
            </select>
            {form.programId && !loading.academicYears && academicYears.length === 0 && (
              <div className="form-text">{t('No academic years are configured for this program. Contact an administrator.')}</div>
            )}
          </div>
        )}

        <div>
          <label className="form-label" htmlFor="register-identity-id">{t(form.role === 'student' ? 'University ID' : 'Lecturer ID')}</label>
          <input className="form-control" disabled={submitting} id="register-identity-id" name="identityId" onChange={update} required value={form.identityId} />
        </div>

        <div>
          <label className="form-label" htmlFor="register-email">{t('Email address')}</label>
          <input autoComplete="email" className="form-control" disabled={submitting} id="register-email" name="email" onChange={update} required type="email" value={form.email} />
        </div>

        <div>
          <label className="form-label" htmlFor="register-phone">{t('Phone number (optional)')}</label>
          <input autoComplete="tel" className="form-control" disabled={submitting} id="register-phone" name="phone" onChange={update} type="tel" value={form.phone} />
        </div>

        <div>
          <label className="form-label" htmlFor="register-profile-photo">{t('Profile photo')}</label>
          <input accept="image/png,image/jpeg,image/webp" className="form-control" disabled={submitting} id="register-profile-photo" name="profilePhoto" onChange={update} required type="file" />
        </div>

        <button className="btn btn-primary btn-lg" disabled={submitting || loading.universities} type="submit">
          {t(submitting ? 'Submitting…' : 'Create account')}
        </button>
      </form>
      <p className="text-secondary text-center mt-4 mb-0">{t('Already registered?')} <Link to="/login">{t('Sign in')}</Link></p>
    </AuthPage>
  )
}

export default Register
