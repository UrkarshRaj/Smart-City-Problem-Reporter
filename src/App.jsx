import { useEffect, useRef, useState } from 'react'

import {
  onAuthStateChanged,
  signOut,
} from 'firebase/auth'

import {
  addDoc,
  collection,
  onSnapshot,
  query,
  serverTimestamp,
  where,
} from 'firebase/firestore'

import { auth, db } from './firebase'
import Auth from './Auth'

import './App.css'

// ==========================================
// CLOUDINARY CONFIGURATION
// ==========================================

const CLOUDINARY_CLOUD_NAME = 'nypo6mv6'
const CLOUDINARY_UPLOAD_PRESET = 'citypulse_reports'

// ==========================================
// FORMAT DATE
// ==========================================

function formatDate(timestamp) {
  const date = timestamp?.toDate?.()

  if (!date) return 'Just now'

  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

// ==========================================
// UPLOAD PHOTO TO CLOUDINARY
// ==========================================

async function uploadPhoto(file) {
  const formData = new FormData()

  formData.append('file', file)
  formData.append('upload_preset', CLOUDINARY_UPLOAD_PRESET)

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`,
    {
      method: 'POST',
      body: formData,
    }
  )

  const result = await response.json()

  if (!response.ok) {
    throw new Error(
      result.error?.message || 'Photo upload failed.'
    )
  }

  if (!result.secure_url) {
    throw new Error('Cloudinary did not return an image URL.')
  }

  return result.secure_url
}

// ==========================================
// MAIN APPLICATION
// ==========================================

function App() {

  // Authentication states
  const [user, setUser] = useState(null)
  const [authLoading, setAuthLoading] = useState(true)

  // Complaint states
  const [issues, setIssues] = useState([])
  const [reportsLoading, setReportsLoading] = useState(true)
  const [reportsError, setReportsError] = useState('')

  // Dashboard states
  const [activeTab, setActiveTab] = useState('All Issues')
  const [searchTerm, setSearchTerm] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [selectedIssue, setSelectedIssue] = useState(null)

  // Form states
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState('')
  const [notice, setNotice] = useState('')

  // Photo states
  const [photo, setPhoto] = useState(null)
  const [photoPreview, setPhotoPreview] = useState('')
  const [uploadedPhotoUrl, setUploadedPhotoUrl] = useState('')

  const photoInputRef = useRef(null)

  // ==========================================
  // CHECK FIREBASE AUTHENTICATION
  // ==========================================

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(
      auth,
      (currentUser) => {
        setUser(currentUser)
        setAuthLoading(false)
      }
    )

    return unsubscribe
  }, [])

  // ==========================================
  // CREATE LOCAL PHOTO PREVIEW
  // ==========================================

  useEffect(() => {
    if (!photo) {
      setPhotoPreview('')
      return
    }

    const previewUrl = URL.createObjectURL(photo)

    setPhotoPreview(previewUrl)

    return () => {
      URL.revokeObjectURL(previewUrl)
    }
  }, [photo])

  // ==========================================
  // LOAD CITIZEN REPORTS FROM FIRESTORE
  // ==========================================

  useEffect(() => {
    if (!user) {
      setIssues([])
      setReportsLoading(false)
      return
    }

    setReportsLoading(true)
    setReportsError('')

    const reportsQuery = query(
      collection(db, 'reports'),
      where('userId', '==', user.uid)
    )

    const unsubscribe = onSnapshot(
      reportsQuery,

      (snapshot) => {
        const loadedIssues = snapshot.docs.map(
          (reportDoc) => ({
            id: reportDoc.id,
            ...reportDoc.data(),
          })
        )

        // Show newest reports first
        loadedIssues.sort((a, b) => {
          const dateA = a.createdAt?.toMillis?.() || 0
          const dateB = b.createdAt?.toMillis?.() || 0

          return dateB - dateA
        })

        setIssues(loadedIssues)
        setReportsLoading(false)
        setReportsError('')
      },

      (error) => {
        console.error('Error loading reports:', error)

        setReportsError(
          'Unable to load your reports. Please refresh.'
        )

        setReportsLoading(false)
      }
    )

    return unsubscribe
  }, [user])

  // ==========================================
  // OPEN REPORT FORM
  // ==========================================

  function openReportForm() {
    setFormError('')
    setNotice('')
    setShowForm(true)
  }

  // ==========================================
  // CLOSE REPORT FORM
  // ==========================================

  function closeReportForm() {
    if (submitting) return

    setShowForm(false)
    setFormError('')
    setPhoto(null)
    setUploadedPhotoUrl('')

    if (photoInputRef.current) {
      photoInputRef.current.value = ''
    }
  }

  // ==========================================
  // VALIDATE SELECTED PHOTO
  // ==========================================

  function handlePhotoChange(event) {
    const file = event.currentTarget.files?.[0]

    setFormError('')

    if (!file) {
      setPhoto(null)
      setUploadedPhotoUrl('')
      return
    }

    // Accepted image formats
    const allowedTypes = [
      'image/jpeg',
      'image/png',
      'image/webp',
    ]

    if (!allowedTypes.includes(file.type)) {
      setFormError(
        'Please select a JPG, PNG or WebP image.'
      )

      event.currentTarget.value = ''
      setPhoto(null)
      setUploadedPhotoUrl('')

      return
    }

    // Maximum file size: 5 MB
    if (file.size > 5 * 1024 * 1024) {
      setFormError(
        'Image size must be less than 5 MB.'
      )

      event.currentTarget.value = ''
      setPhoto(null)
      setUploadedPhotoUrl('')

      return
    }

    setPhoto(file)
    setUploadedPhotoUrl('')
  }

  // ==========================================
  // REMOVE SELECTED PHOTO
  // ==========================================

  function removePhoto() {
    setPhoto(null)
    setUploadedPhotoUrl('')

    if (photoInputRef.current) {
      photoInputRef.current.value = ''
    }
  }

  // ==========================================
  // SUBMIT COMPLAINT
  // ==========================================

  async function handleReportSubmit(event) {
    event.preventDefault()

    if (!user) {
      setFormError(
        'Please log in before submitting a report.'
      )
      return
    }

    const form = event.currentTarget
    const formData = new FormData(form)

    const type = String(
      formData.get('type') || ''
    ).trim()

    const location = String(
      formData.get('location') || ''
    ).trim()

    const description = String(
      formData.get('description') || ''
    ).trim()

    // Validate text fields
    if (!type || !location || !description) {
      setFormError(
        'Please fill in all required fields.'
      )
      return
    }

    setFormError('')
    setNotice('')
    setSubmitting(true)

    try {

      // ======================================
      // STEP 1: UPLOAD PHOTO IF SELECTED
      // ======================================

      let photoUrl = uploadedPhotoUrl

      if (photo && !photoUrl) {
        photoUrl = await uploadPhoto(photo)

        // Keep the URL in case Firestore needs retrying.
        setUploadedPhotoUrl(photoUrl)
      }

      // ======================================
      // STEP 2: PREPARE COMPLAINT DATA
      // ======================================

      const reportData = {
        userId: user.uid,
        type,
        location,
        description,
        status: 'Reported',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }

      // Add photo URL only when a photo exists.
      if (photoUrl) {
        reportData.photoUrl = photoUrl
      }

      // ======================================
      // STEP 3: SAVE COMPLAINT TO FIRESTORE
      // ======================================

      const reportRef = await addDoc(
        collection(db, 'reports'),
        reportData
      )

      // Generate complaint reference ID
      const referenceId =
        `SCR-${reportRef.id.slice(0, 8).toUpperCase()}`

      // ======================================
      // STEP 4: SHOW SUCCESS MESSAGE
      // ======================================

      setNotice(
        `Report submitted successfully! Reference ID: ${referenceId}`
      )

      setActiveTab('All Issues')
      setShowForm(false)

      // Reset form
      form.reset()

      setPhoto(null)
      setUploadedPhotoUrl('')

      if (photoInputRef.current) {
        photoInputRef.current.value = ''
      }

    } catch (error) {

      console.error('Error submitting report:', error)

      setFormError(
        error.message || 'Something went wrong. Please try again.'
      )

    } finally {
      setSubmitting(false)
    }
  }

  // ==========================================
  // WAIT FOR AUTHENTICATION
  // ==========================================

  if (authLoading) {
    return (
      <div style={{ padding: 40 }}>
        Loading CityPulse...
      </div>
    )
  }

  // ==========================================
  // SHOW LOGIN PAGE IF USER IS NOT LOGGED IN
  // ==========================================

  if (!user) {
    return <Auth />
  }

  // ==========================================
  // CALCULATE DASHBOARD STATISTICS
  // ==========================================

  const totalReports = issues.length

  const reportedCount = issues.filter(
    (issue) => issue.status === 'Reported'
  ).length

  const inProgressCount = issues.filter(
    (issue) => issue.status === 'In Progress'
  ).length

  const resolvedCount = issues.filter(
    (issue) => issue.status === 'Resolved'
  ).length

  // ==========================================
  // FILTER REPORTS
  // ==========================================

  const normalizedSearchTerm = searchTerm.trim().toLowerCase()

  const visibleIssues = issues.filter((issue) => {
    // Apply the selected status filter first.
    const matchesStatus =
      activeTab === 'All Issues' || issue.status === activeTab

    if (!matchesStatus) return false

    // Search across reference ID, category, location, description and status.
    const referenceId = `SCR-${issue.id.slice(0, 8).toUpperCase()}`
    const searchableText = [
      referenceId,
      issue.type,
      issue.location,
      issue.description,
      issue.status,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()

    return searchableText.includes(normalizedSearchTerm)
  })

  // ==========================================
  // MAIN DASHBOARD UI
  // ==========================================

  return (

    <div className="app">

      {/* ================================== */}
      {/* SIDEBAR */}
      {/* ================================== */}

      <aside className="sidebar">

        <div className="brand">

          <div className="brand-icon">⌂</div>

          <div>
            <h2>CityPulse</h2>
            <span>SMART CITY REPORTER</span>
          </div>

        </div>

        <p className="menu-label">WORKSPACE</p>

        <button className="nav-item selected">
          ▦ &nbsp; Dashboard
        </button>

        <button
          className="nav-item"
          onClick={openReportForm}
        >
          ＋ &nbsp; Report a Problem
        </button>

        <button
          className="nav-item"
          onClick={() => {
            setActiveTab('All Issues')
            setSearchTerm('')
          }}
        >
          ☷ &nbsp; My Reports
        </button>

        <div className="sidebar-bottom">

          <div className="help-card">
            <span>Need assistance?</span>

            <p>
              Help make your city safer, one report at a time.
            </p>
          </div>

          <div className="profile">

            <div className="avatar">
              {user.email?.[0]?.toUpperCase() || 'U'}
            </div>

            <div>
              <strong>Public User</strong>
              <span>Citizen account</span>
            </div>

          </div>

        </div>

      </aside>

      {/* ================================== */}
      {/* MAIN CONTENT */}
      {/* ================================== */}

      <main className="main">

        {/* TOPBAR */}

        <header className="topbar">

          <div className="breadcrumb">
            Workspace <span>/</span> Dashboard
          </div>

          <div className="top-actions">

            <span className="online-dot"></span>

            <span>Citizen Portal</span>

            <span>{user.email}</span>

            <button
              type="button"
              onClick={() => signOut(auth)}
            >
              Log out
            </button>

            <div className="avatar">
              {user.email?.[0]?.toUpperCase() || 'U'}
            </div>

          </div>

        </header>

        {/* DASHBOARD CONTENT */}

        <div className="content">

          {/* ================================== */}
          {/* WELCOME SECTION */}
          {/* ================================== */}

          <section className="welcome">

            <div>

              <p className="eyebrow">
                COMMUNITY • REPORT • IMPROVE
              </p>

              <h1>
                Your city, <span>your voice.</span>
              </h1>

              <p className="subtitle">
                Help improve your neighbourhood by reporting
                road issues that need attention.
              </p>

            </div>

            <button
              className="primary-button"
              onClick={openReportForm}
            >
              ＋ Report an Issue
            </button>

          </section>

          {/* ================================== */}
          {/* HERO SECTION */}
          {/* ================================== */}

          <section className="hero-card">

            <div className="hero-copy">

              <span className="hero-tag">
                BUILD A BETTER CITY
              </span>

              <h2>
                See a road problem?
                <br />
                Let's fix it together.
              </h2>

              <p>
                Report potholes, damaged roads and unsafe
                streets. Your report helps local authorities
                take action.
              </p>

              <button
                className="hero-button"
                onClick={openReportForm}
              >
                Report a road issue <span>→</span>
              </button>

            </div>

            <div className="hero-art" aria-hidden="true">

              <div className="sun"></div>

              <div className="building building-one"></div>

              <div className="building building-two"></div>

              <div className="building building-three"></div>

              <div className="road">
                <div className="road-line"></div>
              </div>

              <div className="pin">⌖</div>

            </div>

          </section>

          {/* ================================== */}
          {/* STATISTICS */}
          {/* ================================== */}

          <section className="stats">

            <div className="stat-card">

              <span className="stat-icon blue">▤</span>

              <span className="stat-label">
                My reports
              </span>

              <strong>{totalReports}</strong>

              <small>Total submissions</small>

            </div>

            <div className="stat-card">

              <span className="stat-icon orange">◷</span>

              <span className="stat-label">
                Awaiting action
              </span>

              <strong>{reportedCount}</strong>

              <small>Reported issues</small>

            </div>

            <div className="stat-card">

              <span className="stat-icon purple">⚙</span>

              <span className="stat-label">
                In progress
              </span>

              <strong>{inProgressCount}</strong>

              <small>Being worked on</small>

            </div>

            <div className="stat-card">

              <span className="stat-icon green">✓</span>

              <span className="stat-label">
                Resolved
              </span>

              <strong>{resolvedCount}</strong>

              <small>Issues addressed</small>

            </div>

          </section>

          {/* ================================== */}
          {/* SUCCESS MESSAGE */}
          {/* ================================== */}

          {notice && (

            <p
              role="status"
              style={{
                color: 'green',
                margin: '16px 0',
              }}
            >
              {notice}
            </p>

          )}

          {/* ================================== */}
          {/* REPORTS SECTION */}
          {/* ================================== */}

          <section className="reports-section">

            <div className="section-heading">

              <div>
                <h2>My reports</h2>

                <p>
                  Track the issues you have reported.
                </p>
              </div>

              <button
                className="text-button"
                onClick={() => {
                  setActiveTab('All Issues')
                  setSearchTerm('')
                }}
              >
                View all reports →
              </button>

            </div>

            {/* REPORT FILTERS */}

            <div className="filters">

              {[
                'All Issues',
                'Reported',
                'In Progress',
                'Resolved',
              ].map((tab) => (

                <button
                  key={tab}
                  className={
                    activeTab === tab
                      ? 'filter active'
                      : 'filter'
                  }
                  onClick={() => setActiveTab(tab)}
                >
                  {tab}
                </button>

              ))}

            </div>

            {/* SEARCH REPORTS */}
            <div
              className="report-search"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                margin: '18px 0',
                flexWrap: 'wrap',
              }}
            >
              <input
                type="search"
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder="Search by reference ID, location, category or keyword..."
                aria-label="Search your reports"
                style={{
                  flex: '1 1 260px',
                  minWidth: 0,
                  padding: '12px 14px',
                  border: '1px solid #d8dee8',
                  borderRadius: '9px',
                  font: 'inherit',
                  boxSizing: 'border-box',
                }}
              />

              <span aria-live="polite" style={{ color: '#687386', fontSize: '13px' }}>
                {visibleIssues.length} {visibleIssues.length === 1 ? 'report' : 'reports'} found
              </span>

              {searchTerm && (
                <button
                  type="button"
                  className="text-button"
                  onClick={() => setSearchTerm('')}
                >
                  Clear search
                </button>
              )}
            </div>

            {/* REPORT LIST */}

            <div className="report-list">

              {reportsLoading && (

                <p className="empty-state">
                  Loading your reports...
                </p>

              )}

              {reportsError && (

                <p
                  role="alert"
                  className="empty-state"
                >
                  {reportsError}
                </p>

              )}

              {!reportsLoading &&
                !reportsError &&
                visibleIssues.map((issue) => (

                  <article
                    className="report-row"
                    key={issue.id}
                  >

                    <div className="issue-icon">
                      ⌁
                    </div>

                    <div className="issue-info">

                      <strong>
                        {issue.description}
                      </strong>

                      <span>
                        ⌖ &nbsp;{issue.location}
                      </span>

                      <small>
                        SCR-{issue.id.slice(0, 8).toUpperCase()}
                        {' · '}
                        {issue.type}
                        {' · '}
                        {formatDate(issue.createdAt)}
                      </small>

                      {/* DISPLAY UPLOADED PHOTO */}

                      {issue.photoUrl && (

                        <a
                          href={issue.photoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Open uploaded photograph"
                        >

                          <img
                            src={issue.photoUrl}
                            alt={`${issue.type} report`}
                            loading="lazy"
                            style={{
                              width: '120px',
                              height: '85px',
                              objectFit: 'cover',
                              borderRadius: '8px',
                              marginTop: '10px',
                              display: 'block',
                            }}
                          />

                        </a>

                      )}

                    </div>

                    <span
                      className={
                        'status ' +
                        issue.status
                          .toLowerCase()
                          .replace(' ', '-')
                      }
                    >
                      {issue.status}
                    </span>

                    <button
  className="more-button"
  title="View report details"
  type="button"
  onClick={() => setSelectedIssue(issue)}
>
  ···
</button>

                  </article>

                ))}

              {!reportsLoading &&
                !reportsError &&
                visibleIssues.length === 0 && (

                  <p className="empty-state">
                    {normalizedSearchTerm
                      ? 'No reports match your search. Try another keyword.'
                      : 'No reports in this category yet.'}
                  </p>

                )}

            </div>

          </section>

          {/* FOOTER */}

          <footer>
            CityPulse <span>•</span> A smarter way to care for our streets.
          </footer>

        </div>

      </main>

      {/* ================================== */}
      {/* REPORT FORM MODAL */}
      {/* ================================== */}

      {showForm && (

        <div
          className="modal-backdrop"
          onClick={closeReportForm}
        >

          <form
            className="report-modal"
            onSubmit={handleReportSubmit}
            onClick={(event) => event.stopPropagation()}
          >

            {/* CLOSE BUTTON */}

            <button
              type="button"
              className="close-button"
              disabled={submitting}
              onClick={closeReportForm}
            >
              ×
            </button>

            <p className="eyebrow">
              CITIZEN REPORT
            </p>

            <h2>Report a road issue</h2>

            {/* PROBLEM TYPE */}

            <label htmlFor="problemType">
              Problem type

              <select
                id="problemType"
                name="type"
                required
              >

                <option value="">
                  Select problem
                </option>

                <option value="Pothole">
                  Pothole
                </option>

                <option value="Damaged road">
                  Damaged road
                </option>

                <option value="Broken pavement">
                  Broken pavement
                </option>

                <option value="Waterlogging">
                  Waterlogging
                </option>

                <option value="Other">
                  Other
                </option>

              </select>

            </label>

            {/* LOCATION */}

            <label htmlFor="location">
              Location

              <input
                id="location"
                name="location"
                type="text"
                placeholder="Enter road or area name"
                maxLength={200}
                required
              />

            </label>

            {/* DESCRIPTION */}

            <label htmlFor="description">
              Description

              <textarea
                id="description"
                name="description"
                placeholder="Describe the problem..."
                rows="3"
                maxLength={2000}
                required
              />

            </label>

            {/* PHOTO UPLOAD */}

            <label htmlFor="photo">
              Road photograph

              <input
                ref={photoInputRef}
                id="photo"
                name="photo"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handlePhotoChange}
                disabled={submitting}
              />

            </label>

            <p className="form-note">
              Accepted formats: JPG, PNG and WebP.
              Maximum size: 5 MB.
            </p>

            {/* PHOTO PREVIEW */}

            {photoPreview && (

              <div
                style={{
                  marginTop: '12px',
                  marginBottom: '12px',
                }}
              >

                <p>
                  Selected photograph:
                </p>

                <img
                  src={photoPreview}
                  alt="Selected road problem"
                  style={{
                    width: '100%',
                    maxHeight: '180px',
                    objectFit: 'cover',
                    borderRadius: '10px',
                    marginTop: '8px',
                  }}
                />

                <button
                  type="button"
                  disabled={submitting}
                  onClick={removePhoto}
                  style={{
                    marginTop: '8px',
                    cursor: 'pointer',
                  }}
                >
                  Remove photo
                </button>

              </div>

            )}

            {/* ERROR MESSAGE */}

            {formError && (

              <p
                role="alert"
                className="auth-error"
              >
                {formError}
              </p>

            )}

            {/* SUBMIT BUTTON */}

            <button
              className="primary-button full-button"
              type="submit"
              disabled={submitting}
            >

              {submitting
                ? 'Uploading and submitting...'
                : 'Submit report'}

            </button>

            <p className="form-note">
              Your complaint will be saved securely in
              CityPulse. Photograph uploads are handled
              by Cloudinary.
            </p>

          </form>

        </div>

      )}
 {/* COMPLAINT DETAILS MODAL */}

      {selectedIssue && (
        <div
          className="modal-backdrop"
          onClick={() => setSelectedIssue(null)}
        >
          <section
            className="report-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="report-details-title"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="close-button"
              onClick={() => setSelectedIssue(null)}
            >
              ×
            </button>

            <p className="eyebrow">COMPLAINT DETAILS</p>

            <h2 id="report-details-title">
              {selectedIssue.type}
            </h2>

            <div className="issue-info">

              <p>
                <strong>Reference ID:</strong>
                {' '}
                SCR-{selectedIssue.id.slice(0, 8).toUpperCase()}
              </p>

              <p>
                <strong>Category:</strong>
                {' '}
                {selectedIssue.type}
              </p>

              <p>
                <strong>Location:</strong>
                {' '}
                {selectedIssue.location}
              </p>

              <p>
                <strong>Description:</strong>
                {' '}
                {selectedIssue.description}
              </p>

              <p>
                <strong>Submitted on:</strong>
                {' '}
                {formatDate(selectedIssue.createdAt)}
              </p>

              <p>
                <strong>Current status:</strong>
                {' '}
                <span
                  className={
                    'status ' +
                    selectedIssue.status.toLowerCase().replace(' ', '-')
                  }
                >
                  {selectedIssue.status}
                </span>
              </p>

            </div>

            {selectedIssue.photoUrl && (
              <div style={{ marginTop: 16 }}>
                <p><strong>Uploaded photograph</strong></p>

                <a
                  href={selectedIssue.photoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <img
                    src={selectedIssue.photoUrl}
                    alt="Reported civic problem"
                    style={{
                      width: '100%',
                      maxHeight: '250px',
                      objectFit: 'cover',
                      borderRadius: '10px',
                      marginTop: '10px',
                    }}
                  />
                </a>
              </div>
            )}

            <button
              type="button"
              className="primary-button full-button"
              onClick={() => setSelectedIssue(null)}
              style={{ marginTop: 20 }}
            >
              Close details
            </button>

          </section>
        </div>
      )}
    </div>

  )
}

export default App