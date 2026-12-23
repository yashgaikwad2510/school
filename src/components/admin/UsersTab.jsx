import React, { useState, useMemo } from 'react'
import { Edit3, Users, ShieldCheck, Info, Check, Ban } from 'lucide-react'
import { supabase } from '../../lib/supabase.client'
import { Modal, StatusBadge, EmptyState, SearchInput, formatDate, normalizeRole } from './AdminUI'

const PERMISSIONS_MATRIX = [
  { capability: 'View dashboard & published records', admin: true, editor: true, viewer: true },
  { capability: 'Create & edit notices', admin: true, editor: true, viewer: false },
  { capability: 'Delete notices & events', admin: true, editor: false, viewer: false },
  { capability: 'Manage school events', admin: true, editor: true, viewer: false },
  { capability: 'Upload & edit photos / videos', admin: true, editor: true, viewer: false },
  { capability: 'Delete albums & media permanently', admin: true, editor: true, viewer: false },
  { capability: 'Edit School Information & U-DISE', admin: true, editor: false, viewer: false },
  { capability: 'Manage user accounts & roles', admin: true, editor: false, viewer: false },
]

const UsersTab = ({ users = [], currentUserId, isAdmin, onRefresh, notify }) => {
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState({ role: 'viewer', is_active: true })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return users.filter((u) => {
      if (!q) return true
      return `${u.full_name || ''} ${u.email || ''} ${u.role || ''}`.toLowerCase().includes(q)
    })
  }, [users, search])

  const openEdit = (u) => {
    setEditing(u)
    setForm({ role: normalizeRole(u.role), is_active: Boolean(u.is_active) })
    setError('')
  }

  const handleSave = async (e) => {
    e.preventDefault()
    if (!editing || !isAdmin || saving) return
    setError('')
    setSaving(true)
    try {
      // Try admin_update_user_v2 first, falling back to admin_update_user if only 0003 is installed
      let { error: rpcError } = await supabase.rpc('admin_update_user_v2', {
        p_user_id: editing.id,
        p_role: form.role,
        p_is_active: form.is_active,
      })

      if (rpcError && /admin_update_user_v2/i.test(rpcError.message)) {
        const retry = await supabase.rpc('admin_update_user', {
          p_user_id: editing.id,
          p_role: form.role,
          p_is_active: form.is_active,
        })
        rpcError = retry.error
      }

      if (rpcError) throw rpcError
      notify?.('success', `Updated ${editing.email} to ${form.role} (${form.is_active ? 'Active' : 'Inactive'}).`)
      setEditing(null)
      await onRefresh?.()
    } catch (err) {
      setError(err.message || 'Failed to update user account.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <section className="cms-card">
        <div className="cms-card-header">
          <div>
            <h2>User Management</h2>
            <p className="cms-card-subtitle">
              Manage Admin, Editor, and Viewer access enforced by Supabase Row Level Security
            </p>
          </div>
        </div>

        <div className="cms-alert cms-alert-info" style={{ marginBottom: '1rem' }}>
          <Info size={16} />
          <span>
            For security, new user accounts cannot be created with a service-role key from the browser. Add new
            users in <strong>Supabase Dashboard → Authentication → Users</strong>, then assign their role here.
          </span>
        </div>

        <div className="cms-toolbar">
          <SearchInput value={search} onChange={setSearch} placeholder="Search by name, email, or role..." />
        </div>

        {filtered.length === 0 ? (
          <EmptyState icon={Users} title="No matching users" description="No user accounts matched your search." />
        ) : (
          <div className="cms-table-wrap">
            <table className="cms-table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Joined</th>
                  {isAdmin && <th>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {filtered.map((u) => {
                  const displayRole = normalizeRole(u.role)
                  return (
                    <tr key={u.id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                          <span className="cms-avatar" style={{ width: 32, height: 32, fontSize: '0.8rem' }}>
                            {(u.full_name || u.email || 'U').charAt(0).toUpperCase()}
                          </span>
                          <div>
                            <strong style={{ color: '#0c2340' }}>{u.full_name || 'Unnamed User'}</strong>
                            {u.id === currentUserId && (
                              <span className="cms-badge cms-badge-info" style={{ marginLeft: 6 }}>You</span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td>{u.email}</td>
                      <td><StatusBadge status={displayRole} /></td>
                      <td><StatusBadge status={u.is_active ? 'active' : 'inactive'} /></td>
                      <td>{formatDate(u.created_at)}</td>
                      {isAdmin && (
                        <td>
                          <button
                            type="button"
                            className="cms-btn cms-btn-secondary cms-btn-sm"
                            onClick={() => openEdit(u)}
                          >
                            <Edit3 size={13} /> Edit Role
                          </button>
                        </td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="cms-card">
        <div className="cms-card-header">
          <div>
            <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <ShieldCheck size={18} /> Role Permissions Matrix
            </h3>
            <p className="cms-card-subtitle">Permissions enforced in both the UI and Supabase RLS policies</p>
          </div>
        </div>
        <div className="cms-table-wrap">
          <table className="cms-table">
            <thead>
              <tr>
                <th>Permission</th>
                <th>Admin</th>
                <th>Editor</th>
                <th>Viewer</th>
              </tr>
            </thead>
            <tbody>
              {PERMISSIONS_MATRIX.map((row) => (
                <tr key={row.capability}>
                  <td style={{ fontWeight: 500 }}>{row.capability}</td>
                  <td>{row.admin ? <Check size={17} color="#15803d" /> : <Ban size={15} color="#94a3b8" />}</td>
                  <td>{row.editor ? <Check size={17} color="#15803d" /> : <Ban size={15} color="#94a3b8" />}</td>
                  <td>{row.viewer ? <Check size={17} color="#15803d" /> : <Ban size={15} color="#94a3b8" />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <Modal
        open={Boolean(editing)}
        title="Edit User Role & Status"
        subtitle={editing?.email || ''}
        size="sm"
        onClose={() => !saving && setEditing(null)}
      >
        <form className="cms-form" onSubmit={handleSave}>
          {error && <div className="cms-alert cms-alert-error">{error}</div>}
          <div className="cms-field">
            <label>Role</label>
            <select
              className="cms-select"
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value })}
            >
              <option value="admin">Admin (Full CMS & User Management)</option>
              <option value="editor">Editor (Create & Manage Content/Media)</option>
              <option value="viewer">Viewer (Read-Only Access)</option>
            </select>
          </div>
          <div className="cms-field">
            <label>Account Status</label>
            <select
              className="cms-select"
              value={form.is_active ? 'active' : 'inactive'}
              onChange={(e) => setForm({ ...form, is_active: e.target.value === 'active' })}
            >
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>
          <div className="cms-modal-footer">
            <button type="button" className="cms-btn cms-btn-secondary" onClick={() => setEditing(null)}>Cancel</button>
            <button type="submit" className="cms-btn cms-btn-primary" disabled={saving}>
              {saving ? 'Updating...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  )
}

export default UsersTab
