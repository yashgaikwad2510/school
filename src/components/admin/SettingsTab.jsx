import React, { useState } from 'react'
import { Save, ShieldCheck, Database, HardDrive } from 'lucide-react'
import { supabase } from '../../lib/supabase.client'
import { CORRECT_UDISE_NUMBER } from '../../lib/cms'
import { STORAGE_BUCKETS, PHOTO_MAX_BYTES, VIDEO_MAX_BYTES, ATTACHMENT_MAX_BYTES, formatBytes } from '../../lib/storage'

const SettingsTab = ({ user, profile, roleLabel, onProfileUpdated, notify }) => {
  const [fullName, setFullName] = useState(profile?.full_name || '')
  const [saving, setSaving] = useState(false)

  const handleSaveName = async (e) => {
    e.preventDefault()
    if (!user?.id || !fullName.trim()) return
    setSaving(true)
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ full_name: fullName.trim() })
        .eq('id', user.id)
      if (error) throw error
      notify?.('success', 'Your display name has been updated.')
      await onProfileUpdated?.(user.id)
    } catch (err) {
      notify?.('error', err.message || 'Failed to update profile name.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <section className="cms-card">
        <div className="cms-card-header">
          <div>
            <h2>Account Settings</h2>
            <p className="cms-card-subtitle">Update your personal display name</p>
          </div>
        </div>
        <form className="cms-form" onSubmit={handleSaveName} style={{ maxWidth: 480 }}>
          <div className="cms-field">
            <label>Email Address</label>
            <input className="cms-input" value={user?.email || ''} disabled />
          </div>
          <div className="cms-field">
            <label>Assigned Role</label>
            <input className="cms-input" value={roleLabel} disabled />
          </div>
          <div className="cms-field">
            <label>Display Name</label>
            <input
              className="cms-input"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Your full name"
              required
            />
          </div>
          <div>
            <button type="submit" className="cms-btn cms-btn-primary" disabled={saving}>
              <Save size={15} /> {saving ? 'Saving...' : 'Save Name'}
            </button>
          </div>
        </form>
      </section>

      <div className="cms-two-col">
        <section className="cms-card">
          <div className="cms-card-header">
            <div>
              <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <HardDrive size={18} /> Storage Configuration
              </h3>
              <p className="cms-card-subtitle">Configured Supabase Storage buckets & limits</p>
            </div>
          </div>
          <div className="cms-activity-list">
            <div className="cms-activity-item">
              <div>
                <strong>Photos Bucket</strong>
                <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
                  <code>{STORAGE_BUCKETS.photos}</code> · JPEG, JPG, PNG, WEBP
                </div>
              </div>
              <span className="cms-badge cms-badge-info">Max {formatBytes(PHOTO_MAX_BYTES)}</span>
            </div>
            <div className="cms-activity-item">
              <div>
                <strong>Videos Bucket</strong>
                <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
                  <code>{STORAGE_BUCKETS.videos}</code> · MP4, WEBM, MOV
                </div>
              </div>
              <span className="cms-badge cms-badge-info">Max {formatBytes(VIDEO_MAX_BYTES)}</span>
            </div>
            <div className="cms-activity-item">
              <div>
                <strong>Notice Attachments Bucket</strong>
                <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
                  <code>{STORAGE_BUCKETS.attachments}</code> · PDF, JPEG, PNG, WEBP
                </div>
              </div>
              <span className="cms-badge cms-badge-info">Max {formatBytes(ATTACHMENT_MAX_BYTES)}</span>
            </div>
          </div>
        </section>

        <section className="cms-card">
          <div className="cms-card-header">
            <div>
              <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <ShieldCheck size={18} /> System & Security
              </h3>
              <p className="cms-card-subtitle">Verified CMS status and school identifier</p>
            </div>
          </div>
          <div className="cms-activity-list">
            <div className="cms-activity-item">
              <div>
                <strong>School U-DISE Number</strong>
                <div style={{ fontSize: '0.78rem', color: '#64748b' }}>Official verified code</div>
              </div>
              <span className="cms-badge cms-badge-success">{CORRECT_UDISE_NUMBER}</span>
            </div>
            <div className="cms-activity-item">
              <div>
                <strong>Row Level Security (RLS)</strong>
                <div style={{ fontSize: '0.78rem', color: '#64748b' }}>Server-side enforcement</div>
              </div>
              <span className="cms-badge cms-badge-success">Enabled</span>
            </div>
            <div className="cms-activity-item">
              <div>
                <strong>Migration File</strong>
                <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
                  <Database size={12} style={{ verticalAlign: '-1px', marginRight: 3 }} />
                  <code>20261223000012_cms_overhaul.sql</code>
                </div>
              </div>
              <span className="cms-badge cms-badge-primary">Ready</span>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}

export default SettingsTab
