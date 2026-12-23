import React, { useState, useEffect } from 'react'
import { Save, Upload, Trash2, AlertCircle } from 'lucide-react'
import { supabase, isSupabaseConfigured } from '../../lib/supabase.client'
import {
  DEFAULT_SCHOOL_PROFILE,
  CORRECT_UDISE_NUMBER,
  broadcastSchoolProfileUpdate,
  invalidateSchoolProfileCache,
} from '../../lib/cms'
import {
  STORAGE_BUCKETS,
  validatePhotoFile,
  buildStoragePath,
  uploadFileWithProgress,
  deleteStorageObject,
  resolveStorageUrl,
  resolveStorageUrls,
} from '../../lib/storage'

const SchoolInfoTab = ({ isAdmin, notify }) => {
  const [form, setForm] = useState(DEFAULT_SCHOOL_PROFILE)
  const [logoPreview, setLogoPreview] = useState('/logo.png')
  const [coverPreviews, setCoverPreviews] = useState([]) // [{ path, url }]
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [uploadingLogo, setUploadingLogo] = useState(false)
  const [uploadingPhoto, setUploadingPhoto] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    ;(async () => {
      if (!isSupabaseConfigured) {
        setLoading(false)
        return
      }
      try {
        const { data, error: dbErr } = await supabase
          .from('school_profile')
          .select('*')
          .eq('id', 1)
          .maybeSingle()

        if (dbErr) {
          if (active) setError(dbErr.message)
        } else if (data && active) {
          setForm({
            ...DEFAULT_SCHOOL_PROFILE,
            ...data,
            udise_number: data.udise_number || CORRECT_UDISE_NUMBER,
          })
          if (data.logo_url) {
            const resolved = await resolveStorageUrl(STORAGE_BUCKETS.photos, data.logo_url)
            if (active && resolved) setLogoPreview(resolved)
          }
          if (Array.isArray(data.cover_photos) && data.cover_photos.length > 0) {
            const urlMap = await resolveStorageUrls(STORAGE_BUCKETS.photos, data.cover_photos)
            if (active) {
              setCoverPreviews(
                data.cover_photos.map((path) => ({ path, url: urlMap.get(path) || '' }))
              )
            }
          }
        }
      } catch (err) {
        if (active) setError(err.message)
      } finally {
        if (active) setLoading(false)
      }
    })()

    return () => {
      active = false
    }
  }, [])

  const updateField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  const handleSave = async (e) => {
    e.preventDefault()
    if (!isAdmin) return
    setError('')

    if (!form.school_name_mr.trim() && !form.school_name_en.trim()) {
      setError('Please enter at least one school name (Marathi or English).')
      return
    }
    if (!form.udise_number.trim()) {
      setError('U-DISE number is required.')
      return
    }

    setSaving(true)
    try {
      const payload = {
        id: 1,
        school_name_en: form.school_name_en.trim(),
        school_name_mr: form.school_name_mr.trim(),
        short_name_en: form.short_name_en.trim(),
        short_name_mr: form.short_name_mr.trim(),
        tagline_en: form.tagline_en.trim(),
        tagline_mr: form.tagline_mr.trim(),
        department_en: form.department_en.trim(),
        department_mr: form.department_mr.trim(),
        udise_number: form.udise_number.trim(),
        address_en: form.address_en.trim(),
        address_mr: form.address_mr.trim(),
        location_en: form.location_en.trim(),
        location_mr: form.location_mr.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        establishment_year: form.establishment_year.trim(),
        introduction_en: form.introduction_en.trim(),
        introduction_mr: form.introduction_mr.trim(),
        history_en: form.history_en.trim(),
        history_mr: form.history_mr.trim(),
        headmaster_name_en: form.headmaster_name_en.trim(),
        headmaster_name_mr: form.headmaster_name_mr.trim(),
        headmaster_designation_en: form.headmaster_designation_en.trim(),
        headmaster_designation_mr: form.headmaster_designation_mr.trim(),
        headmaster_message_en: form.headmaster_message_en.trim(),
        headmaster_message_mr: form.headmaster_message_mr.trim(),
        facilities_en: form.facilities_en.trim(),
        facilities_mr: form.facilities_mr.trim(),
        achievements_en: form.achievements_en.trim(),
        achievements_mr: form.achievements_mr.trim(),
        logo_url: form.logo_url || null,
        cover_photos: Array.isArray(form.cover_photos) ? form.cover_photos : [],
      }

      const { data, error: saveError } = await supabase
        .from('school_profile')
        .upsert(payload, { onConflict: 'id' })
        .select()
        .single()

      if (saveError) throw saveError

      invalidateSchoolProfileCache()
      broadcastSchoolProfileUpdate({
        ...DEFAULT_SCHOOL_PROFILE,
        ...data,
        resolvedLogoUrl: logoPreview || '/logo.png',
      })
      notify?.('success', 'School information saved and updated across the website.')
    } catch (err) {
      setError(
        err.message?.includes('school_profile')
          ? 'Table school_profile is missing. Please run migration 20261223000012_cms_overhaul.sql in Supabase SQL Editor.'
          : err.message || 'Failed to save school information.'
      )
    } finally {
      setSaving(false)
    }
  }

  const handleLogoUpload = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !isAdmin) return
    const validationError = validatePhotoFile(file)
    if (validationError) {
      setError(validationError)
      return
    }
    setUploadingLogo(true)
    setError('')
    try {
      const path = buildStoragePath('school-profile', file.name)
      await uploadFileWithProgress({ bucket: STORAGE_BUCKETS.photos, path, file })
      const resolved = await resolveStorageUrl(STORAGE_BUCKETS.photos, path)
      setForm((prev) => ({ ...prev, logo_url: path }))
      setLogoPreview(resolved || URL.createObjectURL(file))
      notify?.('info', 'Logo uploaded. Click "Save Changes" to apply it across the website.')
    } catch (err) {
      setError(err.message || 'Failed to upload logo.')
    } finally {
      setUploadingLogo(false)
    }
  }

  const handleCoverPhotoUpload = async (e) => {
    const files = Array.from(e.target.files || [])
    e.target.value = ''
    if (!files.length || !isAdmin) return
    setUploadingPhoto(true)
    setError('')
    try {
      const newEntries = []
      for (const file of files) {
        const errMsg = validatePhotoFile(file)
        if (errMsg) {
          setError(errMsg)
          continue
        }
        const path = buildStoragePath('school-profile/photos', file.name)
        await uploadFileWithProgress({ bucket: STORAGE_BUCKETS.photos, path, file })
        const url = (await resolveStorageUrl(STORAGE_BUCKETS.photos, path)) || URL.createObjectURL(file)
        newEntries.push({ path, url })
      }
      if (newEntries.length > 0) {
        setForm((prev) => ({
          ...prev,
          cover_photos: [...(prev.cover_photos || []), ...newEntries.map((x) => x.path)],
        }))
        setCoverPreviews((prev) => [...prev, ...newEntries])
        notify?.('info', `${newEntries.length} school photo(s) uploaded. Click "Save Changes" to persist.`)
      }
    } catch (err) {
      setError(err.message || 'Failed to upload school photographs.')
    } finally {
      setUploadingPhoto(false)
    }
  }

  const handleRemoveCoverPhoto = async (path) => {
    if (!isAdmin) return
    try {
      await deleteStorageObject(STORAGE_BUCKETS.photos, path)
      setForm((prev) => ({
        ...prev,
        cover_photos: (prev.cover_photos || []).filter((p) => p !== path),
      }))
      setCoverPreviews((prev) => prev.filter((item) => item.path !== path))
      notify?.('info', 'Photograph removed. Click "Save Changes" to confirm the profile update.')
    } catch (err) {
      setError(err.message || 'Failed to remove photograph.')
    }
  }

  if (loading) {
    return <div className="cms-card">Loading school information...</div>
  }

  return (
    <form className="cms-card cms-form" onSubmit={handleSave}>
      <div className="cms-card-header">
        <div>
          <h2>School Profile & Information</h2>
          <p className="cms-card-subtitle">
            Manage official school details displayed on the public website. Only one profile record is stored.
          </p>
        </div>
        {isAdmin && (
          <button type="submit" className="cms-btn cms-btn-primary" disabled={saving}>
            <Save size={16} /> {saving ? 'Saving...' : 'Save Changes'}
          </button>
        )}
      </div>

      {!isAdmin && (
        <div className="cms-alert cms-alert-info">
          <AlertCircle size={16} />
          <span>Only Administrators can edit official school information.</span>
        </div>
      )}

      {error && (
        <div className="cms-alert cms-alert-error">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      <div className="cms-form-row">
        <div className="cms-field">
          <label>School Name (English) <span className="cms-required">*</span></label>
          <input
            className="cms-input"
            value={form.school_name_en}
            onChange={(e) => updateField('school_name_en', e.target.value)}
            disabled={!isAdmin}
            required
          />
        </div>
        <div className="cms-field">
          <label>School Name (Marathi) <span className="cms-required">*</span></label>
          <input
            className="cms-input"
            value={form.school_name_mr}
            onChange={(e) => updateField('school_name_mr', e.target.value)}
            disabled={!isAdmin}
            required
          />
        </div>
      </div>

      <div className="cms-form-row">
        <div className="cms-field">
          <label>Short Name (English)</label>
          <input
            className="cms-input"
            value={form.short_name_en}
            onChange={(e) => updateField('short_name_en', e.target.value)}
            disabled={!isAdmin}
          />
        </div>
        <div className="cms-field">
          <label>Short Name (Marathi)</label>
          <input
            className="cms-input"
            value={form.short_name_mr}
            onChange={(e) => updateField('short_name_mr', e.target.value)}
            disabled={!isAdmin}
          />
        </div>
      </div>

      <div className="cms-form-row-3">
        <div className="cms-field">
          <label>U-DISE Number <span className="cms-required">*</span></label>
          <input
            className="cms-input"
            value={form.udise_number}
            onChange={(e) => updateField('udise_number', e.target.value)}
            disabled={!isAdmin}
            required
          />
        </div>
        <div className="cms-field">
          <label>Establishment Year</label>
          <input
            className="cms-input"
            value={form.establishment_year}
            onChange={(e) => updateField('establishment_year', e.target.value)}
            placeholder="e.g. 1940"
            disabled={!isAdmin}
          />
        </div>
        <div className="cms-field">
          <label>Contact Phone</label>
          <input
            className="cms-input"
            value={form.phone}
            onChange={(e) => updateField('phone', e.target.value)}
            disabled={!isAdmin}
          />
        </div>
      </div>

      <div className="cms-form-row">
        <div className="cms-field">
          <label>Email Address</label>
          <input
            type="email"
            className="cms-input"
            value={form.email}
            onChange={(e) => updateField('email', e.target.value)}
            disabled={!isAdmin}
          />
        </div>
        <div className="cms-field">
          <label>Location / Area (English)</label>
          <input
            className="cms-input"
            value={form.location_en}
            onChange={(e) => updateField('location_en', e.target.value)}
            disabled={!isAdmin}
          />
        </div>
      </div>

      <div className="cms-form-row">
        <div className="cms-field">
          <label>Full Address (English)</label>
          <input
            className="cms-input"
            value={form.address_en}
            onChange={(e) => updateField('address_en', e.target.value)}
            disabled={!isAdmin}
          />
        </div>
        <div className="cms-field">
          <label>Full Address (Marathi)</label>
          <input
            className="cms-input"
            value={form.address_mr}
            onChange={(e) => updateField('address_mr', e.target.value)}
            disabled={!isAdmin}
          />
        </div>
      </div>

      <div className="cms-form-row">
        <div className="cms-field">
          <label>Headmaster / Principal Name (English)</label>
          <input
            className="cms-input"
            value={form.headmaster_name_en}
            onChange={(e) => updateField('headmaster_name_en', e.target.value)}
            disabled={!isAdmin}
          />
        </div>
        <div className="cms-field">
          <label>Headmaster / Principal Name (Marathi)</label>
          <input
            className="cms-input"
            value={form.headmaster_name_mr}
            onChange={(e) => updateField('headmaster_name_mr', e.target.value)}
            disabled={!isAdmin}
          />
        </div>
      </div>

      <div className="cms-form-row">
        <div className="cms-field">
          <label>School Introduction (English)</label>
          <textarea
            className="cms-textarea"
            value={form.introduction_en}
            onChange={(e) => updateField('introduction_en', e.target.value)}
            placeholder="Brief introduction shown on About School page..."
            disabled={!isAdmin}
          />
        </div>
        <div className="cms-field">
          <label>School Introduction (Marathi)</label>
          <textarea
            className="cms-textarea"
            value={form.introduction_mr}
            onChange={(e) => updateField('introduction_mr', e.target.value)}
            placeholder="Marathi introduction..."
            disabled={!isAdmin}
          />
        </div>
      </div>

      <div className="cms-form-row">
        <div className="cms-field">
          <label>School History (English)</label>
          <textarea
            className="cms-textarea"
            value={form.history_en}
            onChange={(e) => updateField('history_en', e.target.value)}
            disabled={!isAdmin}
          />
        </div>
        <div className="cms-field">
          <label>School History (Marathi)</label>
          <textarea
            className="cms-textarea"
            value={form.history_mr}
            onChange={(e) => updateField('history_mr', e.target.value)}
            disabled={!isAdmin}
          />
        </div>
      </div>

      <div className="cms-form-row">
        <div className="cms-field">
          <label>Facilities Summary (English)</label>
          <textarea
            className="cms-textarea"
            value={form.facilities_en}
            onChange={(e) => updateField('facilities_en', e.target.value)}
            disabled={!isAdmin}
          />
        </div>
        <div className="cms-field">
          <label>Achievements Summary (English)</label>
          <textarea
            className="cms-textarea"
            value={form.achievements_en}
            onChange={(e) => updateField('achievements_en', e.target.value)}
            disabled={!isAdmin}
          />
        </div>
      </div>

      <div className="cms-form-row">
        <div className="cms-field">
          <label>School Logo</label>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
            <img src={logoPreview} alt="School Logo" className="cms-logo-preview" onError={(e) => { e.target.src = '/logo.png' }} />
            {isAdmin && (
              <label className="cms-btn cms-btn-secondary cms-btn-sm" style={{ cursor: 'pointer' }}>
                <Upload size={14} /> {uploadingLogo ? 'Uploading...' : 'Upload New Logo'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleLogoUpload}
                  hidden
                  disabled={uploadingLogo}
                />
              </label>
            )}
          </div>
          <span className="cms-field-hint">JPEG, PNG, or WEBP (max 10 MB)</span>
        </div>

        <div className="cms-field">
          <label>School Photographs</label>
          {isAdmin && (
            <label className="cms-btn cms-btn-secondary cms-btn-sm" style={{ cursor: 'pointer', alignSelf: 'flex-start' }}>
              <Upload size={14} /> {uploadingPhoto ? 'Uploading...' : 'Add School Photos'}
              <input
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp"
                onChange={handleCoverPhotoUpload}
                hidden
                disabled={uploadingPhoto}
              />
            </label>
          )}
          {coverPreviews.length > 0 && (
            <div className="cms-album-photo-grid" style={{ marginTop: '0.5rem' }}>
              {coverPreviews.map((photo) => (
                <div key={photo.path} className="cms-album-photo-tile">
                  <img src={photo.url} alt="School" />
                  {isAdmin && (
                    <button
                      type="button"
                      className="tile-remove"
                      onClick={() => handleRemoveCoverPhoto(photo.path)}
                      title="Remove photo"
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {isAdmin && (
        <div className="cms-modal-footer">
          <button type="submit" className="cms-btn cms-btn-primary" disabled={saving}>
            <Save size={16} /> {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      )}
    </form>
  )
}

export default SchoolInfoTab
