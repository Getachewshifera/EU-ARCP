import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import adminService from '../../services/adminService.js'
import AdminDataTable from './AdminDataTable.jsx'
import { displayValue, getItems, getRecordId } from './adminData.js'
import useLanguage from '../../hooks/useLanguage.js'

function getFieldDefaultValue(field) {
  if (field.defaultValue !== undefined) {
    return Array.isArray(field.defaultValue) ? [...field.defaultValue] : field.defaultValue
  }
  if (field.type === 'checkbox') return false
  return ''
}

function getOptionValue(value) {
  if (value && typeof value === 'object') return getRecordId(value)
  return value == null ? '' : String(value)
}

function getOptionLabel(option, labelField = 'name') {
  return option[labelField]
    || [option.firstName, option.middleName, option.lastName].filter(Boolean).join(' ')
    || option.email
    || getRecordId(option)
}

function AdminResourcePage({
  title,
  description,
  resource,
  fields,
  columns,
  createLabel = 'Add record',
  initialSearch = '',
}) {
  const { t } = useLanguage()
  const navigate = useNavigate()
  const [rows, setRows] = useState([])
  const [form, setForm] = useState({})
  const [editingId, setEditingId] = useState('')
  const [search, setSearch] = useState(initialSearch)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [fieldOptions, setFieldOptions] = useState({})
  const [optionsError, setOptionsError] = useState('')
  const [universityHierarchy, setUniversityHierarchy] = useState(null)
  const optionResources = useMemo(
    () => [...new Set(fields.map((field) => field.optionsResource).filter(Boolean))],
    [fields],
  )

  const load = useCallback(async () => {
    setLoading(true)
    setError('')

    try {
      const response = await adminService.listResource(resource, { limit: 500 })
      setRows(getItems(response))
    } catch (requestError) {
      setError(t(requestError.response?.data?.message || requestError.message || 'Unable to load records.'))
    } finally {
      setLoading(false)
    }
  }, [resource, t])

  useEffect(() => {
    let active = true

    async function loadInitialResource() {
      try {
        const response = await adminService.listResource(resource, { limit: 500 })
        if (active) setRows(getItems(response))
      } catch (requestError) {
        if (active) {
          setError(t(requestError.response?.data?.message || requestError.message || 'Unable to load records.'))
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    loadInitialResource()
    return () => { active = false }
  }, [resource, t])

  useEffect(() => {
    let active = true

    async function loadFieldOptions() {
      try {
        const entries = await Promise.all(optionResources.map(async (optionResource) => {
          const response = await adminService.listResource(optionResource, { limit: 500 })
          return [optionResource, getItems(response)]
        }))
        if (active) {
          setFieldOptions(Object.fromEntries(entries))
          setOptionsError('')
        }
      } catch (requestError) {
        if (active) {
          setOptionsError(t(requestError.response?.data?.message || requestError.message || 'Unable to load selection options.'))
        }
      }
    }

    if (optionResources.length > 0) loadFieldOptions()

    return () => { active = false }
  }, [optionResources, t])

  const visibleRows = useMemo(() => {
    const query = search.trim().toLowerCase()
    if (!query) return rows

    return rows.filter((row) => (
      fields.some(({ name }) => displayValue(row[name]).toLowerCase().includes(query))
    ))
  }, [fields, rows, search])

  function startCreate() {
    setEditingId('')
    setForm(Object.fromEntries(fields.map((field) => [field.name, getFieldDefaultValue(field)])))
    setError('')
  }

  function populateEditForm(row) {
    setEditingId(getRecordId(row))
    setForm(Object.fromEntries(fields.map((field) => {
      const value = row[field.name]
      if (field.type === 'checkbox') return [field.name, Boolean(value)]
      return [field.name, value == null ? getFieldDefaultValue(field) : getOptionValue(value)]
    })))
    setError('')
  }

  async function inspectUniversity(row, action) {
    setForm({})
    setEditingId('')
    setError('')
    setUniversityHierarchy({ action, loading: true, structure: null, error: '' })
    try {
      const response = await adminService.getUniversityStructure(getRecordId(row))
      const structure = response.data?.structure
      if (!structure) throw new Error('The server did not return the university structure.')
      setUniversityHierarchy({ action, loading: false, structure, error: '' })
      if (action === 'edit') populateEditForm(row)
    } catch (requestError) {
      setUniversityHierarchy({
        action,
        loading: false,
        structure: null,
        error: t(requestError.response?.data?.message || requestError.message || 'Unable to load the university structure.'),
      })
    }
  }

  function startEdit(row) {
    if (resource === 'universities') {
      inspectUniversity(row, 'edit')
      return
    }
    populateEditForm(row)
  }

  function updateField(name, value) {
    setForm((current) => {
      const next = { ...current, [name]: value }
      const clearedFields = new Set([name])
      let foundDependent
      do {
        foundDependent = false
        fields.forEach((field) => {
          if (clearedFields.has(field.dependsOn) && !clearedFields.has(field.name)) {
            next[field.name] = getFieldDefaultValue(field)
            clearedFields.add(field.name)
            foundDependent = true
          }
        })
      } while (foundDependent)
      return next
    })
  }

  async function submitForm(event) {
    event.preventDefault()
    setSaving(true)
    setError('')

    try {
      if (editingId) {
        await adminService.updateResource(resource, editingId, form)
      } else {
        await adminService.createResource(resource, form)
      }

      setForm({})
      setEditingId('')
      await load()
    } catch (requestError) {
      setError(t(requestError.response?.data?.message || requestError.message || 'Unable to save this record.'))
    } finally {
      setSaving(false)
    }
  }

  async function performDelete(row) {
    setError('')
    setSaving(true)
    try {
      await adminService.deleteResource(resource, getRecordId(row))
      if (resource === 'universities') setUniversityHierarchy(null)
      await load()
    } catch (requestError) {
      setError(t(requestError.response?.data?.message || requestError.message || 'Unable to delete this record.'))
    } finally {
      setSaving(false)
    }
  }

  function deleteRecord(row) {
    if (resource === 'universities') {
      inspectUniversity(row, 'delete')
      return
    }
    if (getRecordId(row) && window.confirm(t('Delete this record? This action cannot be undone.'))) {
      performDelete(row)
    }
  }

  function confirmDeleteUniversity() {
    const university = universityHierarchy?.structure
    if (!university || university.colleges.length) return
    if (window.confirm(t('Delete this university? This action cannot be undone.'))) {
      performDelete(university)
    }
  }

  function manageHierarchyRecord(entity, record) {
    navigate(`/admin/academic?entity=${encodeURIComponent(entity)}&search=${encodeURIComponent(record.name)}`)
  }

  function renderManageButton(entity, record) {
    return (
      <button
        className="btn btn-sm btn-outline-primary ms-2"
        onClick={() => manageHierarchyRecord(entity, record)}
        type="button"
      >
        {t('Manage')}
      </button>
    )
  }

  const tableColumns = columns ?? fields.map((field) => ({
    key: field.name,
    label: field.label,
    render: (row) => {
      const value = row[field.name]
      if (field.optionsResource && value != null) {
        const values = Array.isArray(value) ? value : [value]
        const options = fieldOptions[field.optionsResource] || []
        const labels = values.map((entry) => {
          const option = options.find((item) => getRecordId(item) === getOptionValue(entry))
          return option ? getOptionLabel(option, field.optionLabel) : displayValue(entry)
        }).filter(Boolean)
        return labels.join(', ') || '—'
      }
      if (field.type === 'checkbox') return t(value ? 'Yes' : 'No')
      return displayValue(value)
    },
  }))

  return (
    <section>
      <div className="d-flex flex-wrap align-items-start justify-content-between gap-3 mb-4">
        <div>
          <h1 className="h3 mb-1">{t(title)}</h1>
          <p className="text-secondary mb-0">{t(description)}</p>
        </div>
        <button className="btn btn-primary" type="button" onClick={startCreate}>
          {t(createLabel)}
        </button>
      </div>

      {error && <div className="alert alert-danger" role="alert">{error}</div>}
      {optionsError && <div className="alert alert-warning" role="alert">{optionsError}</div>}

      {universityHierarchy && (
        <section className="card mb-4" aria-labelledby="university-hierarchy-heading">
          <div className="card-body">
            <div className="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-3">
              <div>
                <h2 className="h5 mb-1" id="university-hierarchy-heading">
                  {t('University hierarchy')}{universityHierarchy.structure ? `: ${universityHierarchy.structure.name}` : ''}
                </h2>
                <p className="text-secondary mb-0">{t('Review all linked academic records before editing or deleting this university.')}</p>
              </div>
              <button
                className="btn-close"
                aria-label={t('Close hierarchy')}
                onClick={() => {
                  setUniversityHierarchy(null)
                  setForm({})
                  setEditingId('')
                }}
                type="button"
              />
            </div>
            {universityHierarchy.loading && <div role="status">{t('Loading records…')}</div>}
            {universityHierarchy.error && <div className="alert alert-danger" role="alert">{universityHierarchy.error}</div>}
            {universityHierarchy.structure && (
              <>
                {universityHierarchy.structure.colleges.length ? (
                  <ul className="mb-3">
                    {universityHierarchy.structure.colleges.map((college) => (
                      <li key={getRecordId(college)}>
                        <strong>{t('College')}:</strong> {college.name}
                        {renderManageButton('colleges', college)}
                        {college.departments.length > 0 && (
                          <ul>
                            {college.departments.map((department) => (
                              <li key={getRecordId(department)}>
                                <strong>{t('Department')}:</strong> {department.name}
                                {renderManageButton('departments', department)}
                                {department.programs.length > 0 && (
                                  <ul>
                                    {department.programs.map((program) => (
                                      <li key={getRecordId(program)}>
                                        <strong>{t('Program')}:</strong> {program.name}
                                        {renderManageButton('programs', program)}
                                        {program.academicYears.length > 0 && (
                                          <ul>
                                            {program.academicYears.map((academicYear) => (
                                              <li key={getRecordId(academicYear)}>
                                                <strong>{t('Academic year')}:</strong> {academicYear.name}
                                                {renderManageButton('academicYears', academicYear)}
                                              </li>
                                            ))}
                                          </ul>
                                        )}
                                        {program.courses.length > 0 && (
                                          <ul>
                                            {program.courses.map((course) => (
                                              <li key={getRecordId(course)}>
                                                <strong>{t('Course')}:</strong> {course.name}
                                                {renderManageButton('courses', course)}
                                              </li>
                                            ))}
                                          </ul>
                                        )}
                                      </li>
                                    ))}
                                  </ul>
                                )}
                                {department.courses.length > 0 && (
                                  <ul>
                                    {department.courses.map((course) => (
                                      <li key={getRecordId(course)}>
                                        <strong>{t('Course')}:</strong> {course.name}
                                        {renderManageButton('courses', course)}
                                      </li>
                                    ))}
                                  </ul>
                                )}
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-secondary">{t('No colleges or other academic records are linked to this university.')}</p>
                )}
                {universityHierarchy.action === 'edit' && (
                  <p className="mb-0">{t('The university edit form is available below.')}</p>
                )}
                {universityHierarchy.action === 'delete' && (
                  universityHierarchy.structure.colleges.length ? (
                    <div className="alert alert-warning mb-0" role="status">
                      {t('Delete linked records individually using Manage before deleting this university.')}
                    </div>
                  ) : (
                    <button className="btn btn-danger" disabled={saving} onClick={confirmDeleteUniversity} type="button">
                      {t('Delete university')}
                    </button>
                  )
                )}
              </>
            )}
          </div>
        </section>
      )}

      {(editingId || Object.keys(form).length > 0) && (
        <form className="card card-body mb-4" onSubmit={submitForm}>
          <div className="d-flex justify-content-between align-items-center mb-3">
            <h2 className="h5 mb-0">{t(editingId ? 'Edit record' : 'Create record')}</h2>
            <button
              aria-label={t('Close form')}
              className="btn-close"
              type="button"
              onClick={() => { setEditingId(''); setForm({}) }}
            />
          </div>
          <div className="row g-3">
            {fields.map((field) => (
              <div className={field.type === 'textarea' ? 'col-12' : 'col-md-6'} key={field.name}>
                {field.type !== 'checkbox' && (
                  <label className="form-label" htmlFor={`${resource}-${field.name}`}>
                    {t(field.label)}
                  </label>
                )}
                {field.type === 'select' ? (
                  (() => {
                    const options = field.optionsResource ? fieldOptions[field.optionsResource] || [] : field.options || []
                    const parentValue = field.dependsOn ? form[field.dependsOn] : ''
                    const visibleOptions = field.optionParentField && parentValue
                      ? options.filter((option) => getOptionValue(option[field.optionParentField]) === String(parentValue))
                      : options
                    return (
                  <select
                    className="form-select"
                    disabled={Boolean(
                      (field.dependsOn && !parentValue)
                      || (field.optionsResource && !Array.isArray(fieldOptions[field.optionsResource])),
                    )}
                    id={`${resource}-${field.name}`}
                    required={field.required}
                    value={form[field.name] ?? ''}
                    onChange={(event) => updateField(field.name, event.target.value)}
                  >
                    <option value="">{t('Select')} {t(field.label.toLowerCase())}</option>
                    {visibleOptions.map((option) => {
                      const value = field.optionsResource ? getRecordId(option) : option.value
                      const label = field.optionsResource ? getOptionLabel(option, field.optionLabel) : option.label
                      return <option key={value} value={value}>{t(label)}</option>
                    })}
                  </select>
                    )
                  })()
                ) : field.type === 'checkbox' ? (
                  <div className="form-check">
                    <input
                      checked={Boolean(form[field.name])}
                      className="form-check-input"
                      id={`${resource}-${field.name}`}
                      onChange={(event) => updateField(field.name, event.target.checked)}
                      type="checkbox"
                    />
                    <label className="form-check-label" htmlFor={`${resource}-${field.name}`}>{t(field.checkboxLabel || field.label)}</label>
                  </div>
                ) : field.type === 'textarea' ? (
                  <textarea
                    className="form-control"
                    id={`${resource}-${field.name}`}
                    maxLength={field.maxLength}
                    required={field.required}
                    rows="3"
                    value={form[field.name] ?? ''}
                    onChange={(event) => updateField(field.name, event.target.value)}
                  />
                ) : (
                  <input
                    className="form-control"
                    id={`${resource}-${field.name}`}
                    max={field.max}
                    maxLength={field.maxLength}
                    min={field.min}
                    minLength={field.minLength}
                    type={field.type || 'text'}
                    required={field.required}
                    value={form[field.name] ?? ''}
                    onChange={(event) => updateField(field.name, event.target.value)}
                  />
                )}
              </div>
            ))}
          </div>
          <div className="d-flex gap-2 mt-3">
            <button className="btn btn-primary" disabled={saving} type="submit">
              {t(saving ? 'Saving…' : editingId ? 'Save changes' : 'Create')}
            </button>
            <button
              className="btn btn-outline-secondary"
              type="button"
              onClick={() => { setEditingId(''); setForm({}) }}
            >
              {t('Cancel')}
            </button>
          </div>
        </form>
      )}

      <div className="card">
        <div className="card-header bg-white d-flex flex-wrap gap-2 justify-content-between align-items-center py-3">
          <span className="fw-semibold">{rows.length} {t('records')}</span>
          <div className="d-flex gap-2">
            <input
              aria-label={`${t('Search')} ${t(title.toLowerCase())}`}
              className="form-control"
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t('Search records')}
              type="search"
              value={search}
            />
            <button className="btn btn-outline-secondary" disabled={loading} onClick={load} type="button">
              {t('Refresh')}
            </button>
          </div>
        </div>
        {loading ? (
          <div className="p-4 text-secondary" role="status">{t('Loading records…')}</div>
        ) : (
          <AdminDataTable
            actions={(row) => (
              <>
                <button className="btn btn-sm btn-outline-primary me-2" onClick={() => startEdit(row)} type="button">
                  {t('Edit')}
                </button>
                <button className="btn btn-sm btn-outline-danger" onClick={() => deleteRecord(row)} type="button">
                  {t('Delete')}
                </button>
              </>
            )}
            columns={tableColumns}
            emptyMessage={t(search ? 'No records match your search.' : 'No records have been added yet.')}
            rows={visibleRows}
          />
        )}
      </div>
    </section>
  )
}

export default AdminResourcePage
