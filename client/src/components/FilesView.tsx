import React, { useEffect, useRef, useState } from 'react';
import { Upload, Search, Download, Trash2, FileText, Image as ImageIcon, Film, Eye, X } from 'lucide-react';
import { api, getToken, resolveApiUrl } from '../services/api';
import type { SharedFile, User } from '../types';

interface Props {
  currentUser: User;
}

export const FilesView: React.FC<Props> = ({ currentUser }) => {
  const [files, setFiles] = useState<SharedFile[]>([]);
  const [search, setSearch] = useState('');
  const [previewFile, setPreviewFile] = useState<SharedFile | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const load = async (q = search) => {
    const res = await api.getFiles(q);
    setFiles(res.files);
  };

  useEffect(() => {
    const t = setTimeout(() => load(search), 180);
    return () => clearTimeout(t);
  }, [search]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await api.uploadFile(file, file.name, { permissions: 'team' });
    e.target.value = '';
    load();
  };

  const formatBytes = (b: number) => {
    if (b < 1024) return `${b} B`;
    if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
    return `${(b / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className="main-pane" style={{ padding: 24, overflowY: 'auto', gap: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ fontSize: 22 }}>Files</h2>
          <p style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>
            Shared documents, media previews, and permission-controlled team storage
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <div style={{ position: 'relative' }}>
            <Search size={14} style={{ position: 'absolute', left: 10, top: 12, color: 'var(--text-muted)' }} />
            <input
              className="input"
              placeholder="Search files..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ paddingLeft: 30, width: 220 }}
            />
          </div>
          <input type="file" ref={inputRef} hidden onChange={handleUpload} />
          <button className="btn btn-primary" onClick={() => inputRef.current?.click()}>
            <Upload size={16} /> Upload File
          </button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(270px, 1fr))', gap: 14 }}>
        {files.map((f) => {
          const isImg = f.mime_type.startsWith('image/');
          const isVid = f.mime_type.startsWith('video/');
          return (
            <div key={f.id} className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 10,
                    background: 'var(--brand-soft)',
                    color: 'var(--brand-primary)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {isImg ? <ImageIcon size={20} /> : isVid ? <Film size={20} /> : <FileText size={20} />}
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: 600, fontSize: 13.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {f.original_name}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    {formatBytes(f.size)} • {f.uploader_name}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 'auto' }}>
                <select
                  className="select"
                  disabled={f.uploaded_by !== currentUser.id}
                  value={f.permissions}
                  onChange={async (e) => {
                    await api.updateFilePermissions(f.id, e.target.value);
                    load();
                  }}
                  style={{ width: 110, padding: '4px 8px', fontSize: 12 }}
                >
                  <option value="public">Public</option>
                  <option value="team">Team</option>
                  <option value="private">Private</option>
                </select>

                <div style={{ display: 'flex', gap: 4 }}>
                  <button className="btn-icon" onClick={() => setPreviewFile(f)} title="Preview">
                    <Eye size={16} />
                  </button>
                  <a
                    className="btn-icon"
                    style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                    href={resolveApiUrl(`/api/files/${f.id}/download?token=${getToken()}`)}
                    title="Download"
                  >
                    <Download size={16} />
                  </a>
                  {f.uploaded_by === currentUser.id && (
                    <button
                      className="btn-icon"
                      onClick={async () => {
                        await api.deleteFile(f.id);
                        load();
                      }}
                      title="Delete"
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {previewFile && (
        <div className="modal-backdrop" onClick={() => setPreviewFile(null)}>
          <div className="modal-card" style={{ maxWidth: 680 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{previewFile.original_name}</h3>
              <button className="btn-icon" onClick={() => setPreviewFile(null)}>
                <X size={18} />
              </button>
            </div>
            <div className="modal-body" style={{ alignItems: 'center' }}>
              {previewFile.mime_type.startsWith('image/') ? (
                <img
                  src={resolveApiUrl(`/api/files/${previewFile.id}/preview?token=${getToken()}`)}
                  alt={previewFile.original_name}
                  style={{ maxWidth: '100%', maxHeight: 420, borderRadius: 10 }}
                />
              ) : previewFile.mime_type.startsWith('video/') ? (
                <video
                  controls
                  src={resolveApiUrl(`/api/files/${previewFile.id}/preview?token=${getToken()}`)}
                  style={{ maxWidth: '100%', maxHeight: 420, borderRadius: 10 }}
                />
              ) : (
                <iframe
                  src={resolveApiUrl(`/api/files/${previewFile.id}/preview?token=${getToken()}`)}
                  title={previewFile.original_name}
                  style={{ width: '100%', height: 380, border: '1px solid var(--border-subtle)', borderRadius: 8, background: '#fff' }}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
