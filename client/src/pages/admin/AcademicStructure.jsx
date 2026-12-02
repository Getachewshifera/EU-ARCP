import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import adminService from '../../services/adminService'
import useLanguage from '../../hooks/useLanguage.js'
import './academicStructure.css'

const objectIdPattern = /^[a-f\d]{24}$/i
const labels = {
  college: 'College',
  department: 'Department',
  program: 'Program',
  year: 'Year',
}

function cloneStructure(structure) {
  return JSON.parse(JSON.stringify(structure))
}

function nodeKey(record) {
  return record._id || record.localId
}

function makeLocalId() {
  return `draft-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function getSiblingRecords(structure, type, parentId) {
  if (type === 'college') return structure.colleges
  for (const college of structure.colleges) {
    if (type === 'department' && nodeKey(college) === parentId) return college.departments
    for (const department of college.departments) {
      if (type === 'program' && nodeKey(department) === parentId) return department.programs
      for (const program of department.programs) {
        if (type === 'year' && nodeKey(program) === parentId) return program.years
      }
    }
  }
  return []
}

function updateSiblingRecords(structure, type, parentId, update) {
  if (type === 'college') return { ...structure, colleges: update(structure.colleges) }
  return {
    ...structure,
    colleges: structure.colleges.map((college) => {
      if (type === 'department' && nodeKey(college) === parentId) {
        return { ...college, departments: update(college.departments) }
      }
      return {
        ...college,
        departments: college.departments.map((department) => {
          if (type === 'program' && nodeKey(department) === parentId) {
            return { ...department, programs: update(department.programs) }
          }
          return {
            ...department,
            programs: department.programs.map((program) => (
              type === 'year' && nodeKey(program) === parentId
                ? { ...program, years: update(program.years) }
                : program
            )),
          }
        }),
      }
    }),
  }
}

function countDescendants(record, type) {
  if (type === 'college') {
    return record.departments.reduce(
      (count, department) => count + 1 + countDescendants(department, 'department'),
      0,
    )
  }
  if (type === 'department') {
    return record.programs.reduce(
      (count, program) => count + 1 + countDescendants(program, 'program'),
      0,
    )
  }
  if (type === 'program') return record.years.length
  return 0
}

function validateNameList(records, label, maxNameLength) {
  const names = new Set()
  for (const record of records) {
    const name = record.name?.trim()
    if (!name) return `${label} name cannot be empty.`
    if (name.length > maxNameLength) return `${label} name cannot exceed ${maxNameLength} characters.`
    const normalized = name.toLocaleLowerCase()
    if (names.has(normalized)) return `Duplicate ${label.toLocaleLowerCase()} name: ${name}.`
    names.add(normalized)
    if (record.description && record.description.length > 2000) {
      return `${label} description cannot exceed 2000 characters.`
    }
  }
  return null
}

function validateDraft(draft) {
  const collegeError = validateNameList(draft.colleges, 'College', 160)
  if (collegeError) return collegeError
  for (const college of draft.colleges) {
    const departmentError = validateNameList(college.departments, 'Department', 160)
    if (departmentError) return departmentError
    for (const department of college.departments) {
      const programError = validateNameList(department.programs, 'Program', 160)
      if (programError) return programError
      for (const program of department.programs) {
        const duration = program.duration
        if (duration !== null && duration !== undefined && (!Number.isInteger(duration) || duration < 1 || duration > 20)) {
          return `Program "${program.name}" duration must be between 1 and 20 years.`
        }
        if (program.degree && program.degree.length > 80) return `Program "${program.name}" degree cannot exceed 80 characters.`
        const yearError = validateNameList(program.years, 'Year', 50)
        if (yearError) return yearError
      }
    }
  }
  return null
}

function toApiStructure(draft) {
  const persistedId = (record) => (
    typeof record._id === 'string' && objectIdPattern.test(record._id)
      ? { _id: record._id }
      : {}
  )
  return {
    colleges: draft.colleges.map((college) => ({
      ...persistedId(college),
      name: college.name.trim(),
      description: college.description || '',
      departments: college.departments.map((department) => ({
        ...persistedId(department),
        name: department.name.trim(),
        description: department.description || '',
        programs: department.programs.map((program) => ({
          ...persistedId(program),
          name: program.name.trim(),
          degree: program.degree || '',
          duration: program.duration ?? null,
          description: program.description || '',
          years: program.years.map((year) => ({
            ...persistedId(year),
            name: year.name.trim(),
            description: year.description || '',
          })),
        })),
      })),
    })),
  }
}

function HierarchySection({ title, name, onEdit, onDelete, children }) {
  const [expanded, setExpanded] = useState(true)
  return (
    <details className="academic-tree-node" open={expanded} onToggle={(event) => setExpanded(event.currentTarget.open)}>
      <summary className="academic-tree-summary">
        <span>{title}: {name}</span>
      </summary>
      <div className="academic-tree-content">
        <div className="academic-tree-actions">
          <button type="button" className="btn btn-sm btn-outline-primary" onClick={onEdit}>Edit</button>
          <button type="button" className="btn btn-sm btn-outline-danger" onClick={onDelete}>Delete</button>
        </div>
        {children}
      </div>
    </details>
  )
}

export default function AcademicStructure() {
  const { t } = useLanguage()
  const [searchParams] = useSearchParams()
  const requestedUniversityId = searchParams.get('universityId') || ''
  const [universities, setUniversities] = useState([])
  const [selectedUniversityId, setSelectedUniversityId] = useState('')
  const [draft, setDraft] = useState(null)
  const [baseline, setBaseline] = useState(null)
  const [editor, setEditor] = useState(null)
  const [editorValues, setEditorValues] = useState({})
  const [editorError, setEditorError] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loadingUniversities, setLoadingUniversities] = useState(true)
  const [loadingStructure, setLoadingStructure] = useState(false)
  const [saving, setSaving] = useState(false)

  const structureChanged = useMemo(
    () => Boolean(draft && baseline && JSON.stringify(draft) !== JSON.stringify(baseline)),
    [draft, baseline],
  )
  const hasUnsavedChanges = structureChanged || Boolean(editor)
  const selectedUniversity = universities.find((university) => university._id === selectedUniversityId)

  useEffect(() => {
    let active = true
    adminService.listResource('universities', { limit: 500 })
      .then((response) => {
        if (!active) return
        const items = response.data.items || response.data
        setUniversities(items)
        const requested = items.find((item) => item._id === requestedUniversityId)
        setDraft(null)
        setBaseline(null)
        setEditor(null)
        setLoadingStructure(Boolean(requested?._id))
        setSelectedUniversityId(requested?._id || '')
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || requestError.message || t('Unable to load universities.'))
      })
      .finally(() => {
        if (active) setLoadingUniversities(false)
      })
    return () => { active = false }
  }, [requestedUniversityId, t])

  useEffect(() => {
    if (!selectedUniversityId) {
      return undefined
    }
    let active = true
    adminService.getAcademicStructure(selectedUniversityId)
      .then((response) => {
        if (!active) return
        const structure = response.data.structure
        setDraft(structure)
        setBaseline(cloneStructure(structure))
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || requestError.message || t('Unable to load academic structure.'))
      })
      .finally(() => {
        if (active) setLoadingStructure(false)
      })
    return () => { active = false }
  }, [selectedUniversityId, t])

  useEffect(() => {
    if (!hasUnsavedChanges) return undefined
    const message = t('You have unsaved academic structure changes. Leave without saving?')
    const beforeUnload = (event) => {
      event.preventDefault()
      event.returnValue = message
      return message
    }
    const guardLinks = (event) => {
      const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null
      if (!anchor || anchor.target === '_blank' || anchor.hasAttribute('download')) return
      const destination = new URL(anchor.href, window.location.href)
      if (destination.href === window.location.href) return
      if (!window.confirm(message)) {
        event.preventDefault()
        event.stopPropagation()
      }
    }
    window.addEventListener('beforeunload', beforeUnload)
    document.addEventListener('click', guardLinks, true)
    return () => {
      window.removeEventListener('beforeunload', beforeUnload)
      document.removeEventListener('click', guardLinks, true)
    }
  }, [hasUnsavedChanges, t])

  function chooseUniversity(universityId) {
    if (universityId === selectedUniversityId) return
    if (hasUnsavedChanges && !window.confirm(t('Discard unsaved changes and load another university?'))) return
    setDraft(null)
    setBaseline(null)
    setEditor(null)
    setEditorError('')
    setLoadingStructure(Boolean(universityId))
    setError('')
    setNotice('')
    setSelectedUniversityId(universityId)
  }

  function openEditor(type, parentId, record = null) {
    setEditor({ type, parentId, recordId: record ? nodeKey(record) : null })
    setEditorValues(record ? {
      name: record.name || '',
      description: record.description || '',
      degree: record.degree || '',
      duration: record.duration ?? '',
    } : { name: '', description: '', degree: '', duration: '' })
    setEditorError('')
    setError('')
    setNotice('')
  }

  function submitEditor(event) {
    event.preventDefault()
    const name = editorValues.name.trim()
    if (!name) {
      setEditorError(`${labels[editor.type]} name cannot be empty.`)
      return
    }
    const nameLimit = editor.type === 'year' ? 50 : 160
    if (name.length > nameLimit) {
      setEditorError(`${labels[editor.type]} name cannot exceed ${nameLimit} characters.`)
      return
    }
    const siblings = getSiblingRecords(draft, editor.type, editor.parentId)
    const duplicate = siblings.some((record) => (
      nodeKey(record) !== editor.recordId && record.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase()
    ))
    if (duplicate) {
      setEditorError(`A ${labels[editor.type].toLocaleLowerCase()} with this name already exists here.`)
      return
    }
    const description = (editorValues.description || '').trim()
    if (description.length > 2000) {
      setEditorError('Description cannot exceed 2000 characters.')
      return
    }
    let duration = null
    if (editor.type === 'program' && editorValues.duration !== '') {
      duration = Number(editorValues.duration)
      if (!Number.isInteger(duration) || duration < 1 || duration > 20) {
        setEditorError('Program duration must be a whole number between 1 and 20 years.')
        return
      }
    }

    const existing = siblings.find((record) => nodeKey(record) === editor.recordId)
    const updated = {
      ...(existing || { localId: makeLocalId() }),
      name,
      description,
    }
    if (editor.type === 'college' && !existing) updated.departments = []
    if (editor.type === 'department' && !existing) updated.programs = []
    if (editor.type === 'program') {
      updated.degree = (editorValues.degree || '').trim()
      updated.duration = duration
      if (!existing) updated.years = []
    }
    setDraft((current) => updateSiblingRecords(current, editor.type, editor.parentId, (records) => (
      existing
        ? records.map((record) => nodeKey(record) === editor.recordId ? updated : record)
        : [...records, updated]
    )))
    setEditor(null)
    setEditorError('')
  }

  function deleteRecord(type, parentId, record) {
    const descendants = countDescendants(record, type)
    const message = descendants
      ? `Deleting this ${labels[type].toLowerCase()} will also remove its ${descendants} descendant record(s) from this unsaved academic structure.\n\nAre you sure?`
      : `Delete "${record.name}" from this unsaved academic structure?`
    if (!window.confirm(message)) return
    setDraft((current) => updateSiblingRecords(current, type, parentId, (records) => (
      records.filter((candidate) => nodeKey(candidate) !== nodeKey(record))
    )))
    setNotice('')
    setError('')
  }

  function cancelChanges() {
    if (hasUnsavedChanges && !window.confirm(t('Discard all unsaved academic structure changes?'))) return
    if (baseline) setDraft(cloneStructure(baseline))
    setEditor(null)
    setEditorError('')
    setError('')
    setNotice('')
  }

  async function saveChanges() {
    const validationError = validateDraft(draft)
    if (validationError) {
      setError(validationError)
      return
    }
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const response = await adminService.saveAcademicStructure(selectedUniversityId, toApiStructure(draft))
      const saved = response.data.structure
      setDraft(saved)
      setBaseline(cloneStructure(saved))
      setNotice(t('Academic structure saved successfully.'))
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || t('Unable to save academic structure. Your changes are still available to retry.'))
    } finally {
      setSaving(false)
    }
  }

  function renderYear(year, programId) {
    return (
      <HierarchySection
        key={nodeKey(year)}
        title="Year"
        name={year.name}
        onEdit={() => openEditor('year', programId, year)}
        onDelete={() => deleteRecord('year', programId, year)}
      />
    )
  }

  function renderProgram(program, departmentId) {
    const programId = nodeKey(program)
    return (
      <HierarchySection
        key={programId}
        title="Program"
        name={program.name}
        onEdit={() => openEditor('program', departmentId, program)}
        onDelete={() => deleteRecord('program', departmentId, program)}
      >
        <div className="academic-tree-meta">
          {program.degree && <span>{program.degree}</span>}
          {program.duration && <span>{program.duration} years</span>}
        </div>
        <button type="button" className="btn btn-sm btn-outline-success academic-add-button" disabled={Boolean(editor) || saving} onClick={() => openEditor('year', programId)}>
          + Add Year
        </button>
        <div className="academic-tree-children">
          {program.years.map((year) => renderYear(year, programId))}
        </div>
      </HierarchySection>
    )
  }

  function renderDepartment(department, collegeId) {
    const departmentId = nodeKey(department)
    return (
      <HierarchySection
        key={departmentId}
        title="Department"
        name={department.name}
        onEdit={() => openEditor('department', collegeId, department)}
        onDelete={() => deleteRecord('department', collegeId, department)}
      >
        <button type="button" className="btn btn-sm btn-outline-success academic-add-button" disabled={Boolean(editor) || saving} onClick={() => openEditor('program', departmentId)}>
          + Add Program
        </button>
        <div className="academic-tree-children">
          {department.programs.map((program) => renderProgram(program, departmentId))}
        </div>
      </HierarchySection>
    )
  }

  function renderCollege(college) {
    const collegeId = nodeKey(college)
    return (
      <HierarchySection
        key={collegeId}
        title="College"
        name={college.name}
        onEdit={() => openEditor('college', null, college)}
        onDelete={() => deleteRecord('college', null, college)}
      >
        <button type="button" className="btn btn-sm btn-outline-success academic-add-button" disabled={Boolean(editor) || saving} onClick={() => openEditor('department', collegeId)}>
          + Add Department
        </button>
        <div className="academic-tree-children">
          {college.departments.map((department) => renderDepartment(department, collegeId))}
        </div>
      </HierarchySection>
    )
  }

  return (
    <div className="container-fluid py-3 academic-structure-page">
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
        <div>
          <h1 className="h3 mb-1">{t('Academic Structure Management')}</h1>
          <p className="text-muted mb-0">{t('Edit one university at a time. Changes remain unsaved until you save.')}</p>
        </div>
        <div className="academic-university-picker">
          <label htmlFor="academic-university" className="form-label mb-1">{t('University')}</label>
          <select
            id="academic-university"
            className="form-select"
            value={selectedUniversityId}
            disabled={loadingUniversities || saving}
            onChange={(event) => chooseUniversity(event.target.value)}
          >
            <option value="">{t('Select a university')}</option>
            {universities.map((university) => (
              <option key={university._id} value={university._id}>{university.name}</option>
            ))}
          </select>
        </div>
      </div>

      {error && <div className="alert alert-danger" role="alert">{error}</div>}
      {notice && <div className="alert alert-success" role="status">{notice}</div>}
      {loadingUniversities && <p role="status">{t('Loading universities...')}</p>}
      {!loadingUniversities && !universities.length && <div className="alert alert-info">{t('No universities are available to manage.')}</div>}

      {selectedUniversityId && (
        <>
          <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
            <h2 className="h5 mb-0">{selectedUniversity?.name || draft?.universityName}</h2>
            <div className="d-flex gap-2">
              <button type="button" className="btn btn-outline-secondary" disabled={!hasUnsavedChanges || saving} onClick={cancelChanges}>
                {t('Cancel')}
              </button>
              <button type="button" className="btn btn-primary" disabled={!structureChanged || Boolean(editor) || saving || loadingStructure} onClick={saveChanges}>
                {saving ? t('Saving...') : t('Save Changes')}
              </button>
            </div>
          </div>

          {loadingStructure && <p role="status">{t('Loading academic structure...')}</p>}
          {!loadingStructure && draft && (
            <div className="card">
              <div className="card-body">
                {editor && (
                  <form className="academic-editor-form border rounded p-3 mb-4" onSubmit={submitEditor}>
                    <h3 className="h6">{editor.recordId ? `Edit ${labels[editor.type]}` : `Add ${labels[editor.type]}`}</h3>
                    <div className="row g-3">
                      <div className="col-md-6">
                        <label className="form-label" htmlFor="academic-record-name">{labels[editor.type]} name</label>
                        <input
                          id="academic-record-name"
                          className="form-control"
                          maxLength={editor.type === 'year' ? 50 : 160}
                          autoFocus
                          value={editorValues.name}
                          onChange={(event) => setEditorValues((current) => ({ ...current, name: event.target.value }))}
                        />
                      </div>
                      {editor.type === 'program' && (
                        <>
                          <div className="col-md-3">
                            <label className="form-label" htmlFor="academic-program-degree">Degree</label>
                            <input
                              id="academic-program-degree"
                              className="form-control"
                              maxLength={80}
                              value={editorValues.degree}
                              onChange={(event) => setEditorValues((current) => ({ ...current, degree: event.target.value }))}
                            />
                          </div>
                          <div className="col-md-3">
                            <label className="form-label" htmlFor="academic-program-duration">Duration (years)</label>
                            <input
                              id="academic-program-duration"
                              className="form-control"
                              type="number"
                              min="1"
                              max="20"
                              step="1"
                              value={editorValues.duration}
                              onChange={(event) => setEditorValues((current) => ({ ...current, duration: event.target.value }))}
                            />
                          </div>
                        </>
                      )}
                      <div className="col-12">
                        <label className="form-label" htmlFor="academic-record-description">{t('Description')}</label>
                        <textarea
                          id="academic-record-description"
                          className="form-control"
                          rows="2"
                          maxLength={2000}
                          value={editorValues.description}
                          onChange={(event) => setEditorValues((current) => ({ ...current, description: event.target.value }))}
                        />
                      </div>
                    </div>
                    {editorError && <div className="text-danger mt-2" role="alert">{editorError}</div>}
                    <div className="d-flex gap-2 mt-3">
                      <button type="submit" className="btn btn-primary">{editor.recordId ? t('Update') : t('Add')}</button>
                      <button type="button" className="btn btn-outline-secondary" onClick={() => { setEditor(null); setEditorError('') }}>{t('Discard')}</button>
                    </div>
                  </form>
                )}

                <button type="button" className="btn btn-sm btn-outline-success mb-3" disabled={Boolean(editor) || saving} onClick={() => openEditor('college', null)}>
                  + Add College
                </button>
                {draft.colleges.length ? (
                  <div className="academic-tree-children academic-tree-root">
                    {draft.colleges.map(renderCollege)}
                  </div>
                ) : (
                  <p className="text-muted mb-0">{t('No colleges have been added to this university yet.')}</p>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
