import React from 'react';
import type { PresenceStatus } from '../types';

interface Props {
  name: string;
  color?: string;
  avatarUrl?: string;
  size?: number;
  status?: PresenceStatus;
  showPresence?: boolean;
}

export const Avatar: React.FC<Props> = ({
  name,
  color = '#0F766E',
  avatarUrl,
  size = 38,
  status,
  showPresence = false,
}) => {
  const initials = (name || 'U')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');

  return (
    <div className="avatar-wrap" style={{ width: size, height: size }}>
      <div
        className="avatar"
        style={{
          width: size,
          height: size,
          backgroundColor: color,
          fontSize: Math.max(11, Math.round(size * 0.37)),
          overflow: 'hidden',
        }}
      >
        {avatarUrl ? (
          <img src={avatarUrl} alt={name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        ) : (
          initials
        )}
      </div>
      {showPresence && status && <span className={`presence-dot presence-dot--${status}`} title={status} />}
    </div>
  );
};
