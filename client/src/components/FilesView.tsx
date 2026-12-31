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
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const closePreview = () => {
    setPreviewFile(null);
    setPreviewError(null);
    if (previewBlobUrl) {
      URL.revokeObjectURL(previewBlobUrl);
      setPreviewBlobUrl(null);
    }
  };

  const openPreview = async (f: SharedFile) => {
    closePreview();
    setPreviewFile(f);
    try {
      const resp = await fetch(resolveApiUrl(`/api/files/${f.id}/preview`), {
        headers: { Authorization: `Bearer ${getToken() || ''}` },
      });
      if (!resp.ok) {
        setPreviewError('File preview is unavailable (file not found on server).');
        return;
      }
      const blob = await resp.blob();
      setPreviewBlobUrl(URL.createObjectURL(blob));
    } catch {
      setPreviewError('Failed to load file preview.');
    }
  };

  const handleDownload = async (f: SharedFile) => {
    try {
      const resp = await fetch(resolveApiUrl(`/api/files/${f.id}/download`), {
        headers: { Authorization: `Bearer ${getToken() || ''}` },
      });
      if (!resp.ok) {
        alert('File is unavailable on the server.');
        return;
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = f.original_name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch {
      alert('Failed to download file.');
    }
  };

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
                  <button className="btn-icon" onClick={() => void openPreview(f)} title="Preview">
                    <Eye size={16} />
                  </button>
                  <button
                    type="button"
                    className="btn-icon"
                    style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                    onClick={() => void handleDownload(f)}
                    title="Download"
                  >
                    <Download size={16} />
                  </button>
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
        <div className="modal-backdrop" onClick={closePreview}>
          <div className="modal-card" style={{ maxWidth: 680 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{previewFile.original_name}</h3>
              <button className="btn-icon" onClick={closePreview}>
                <X size={18} />
              </button>
            </div>
            <div className="modal-body" style={{ alignItems: 'center' }}>
              {previewError ? (
                <div style={{ padding: 24, color: 'var(--text-secondary)', fontSize: 13.5 }}>{previewError}</div>
              ) : !previewBlobUrl ? (
                <div style={{ padding: 24, color: 'var(--text-muted)', fontSize: 13.5 }}>Loading preview...</div>
              ) : previewFile.mime_type.startsWith('image/') ? (
                <img
                  src={previewBlobUrl}
                  alt={previewFile.original_name}
                  style={{ maxWidth: '100%', maxHeight: 420, borderRadius: 10 }}
                />
              ) : previewFile.mime_type.startsWith('video/') ? (
                <video
                  controls
                  src={previewBlobUrl}
                  style={{ maxWidth: '100%', maxHeight: 420, borderRadius: 10 }}
                />
              ) : (
                <iframe
                  src={previewBlobUrl}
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
