import React, { useState } from 'react';
import { Clock, Smile, Hand, Sparkles, Laptop, Hash, Search } from 'lucide-react';

interface Props {
  onSelect: (emoji: string) => void;
  style?: React.CSSProperties;
}

interface EmojiEntry {
  char: string;
  keywords: string;
}

const CATEGORIES: Array<{
  id: string;
  label: string;
  icon: React.FC<{ size?: number }>;
  emojis: EmojiEntry[];
}> = [
  {
    id: 'smileys',
    label: 'Smileys',
    icon: Smile,
    emojis: [
      { char: '😀', keywords: 'grin happy smile' },
      { char: '😂', keywords: 'laugh joy lol' },
      { char: '🤣', keywords: 'rofl laugh' },
      { char: '😊', keywords: 'blush smile' },
      { char: '😍', keywords: 'love heart eyes' },
      { char: '🤩', keywords: 'star wow excited' },
      { char: '🥳', keywords: 'party celebrate' },
      { char: '😎', keywords: 'cool sunglasses' },
      { char: '🤔', keywords: 'think hmm' },
      { char: '🧐', keywords: 'monocle inspect' },
      { char: '😮', keywords: 'wow surprised' },
      { char: '😢', keywords: 'sad cry tear' },
      { char: '😭', keywords: 'sob cry' },
      { char: '😡', keywords: 'angry mad' },
      { char: '🫡', keywords: 'salute respect' },
      { char: '🙃', keywords: 'upside down silly' },
      { char: '😌', keywords: 'relieved calm' },
      { char: '😱', keywords: 'shocked scream' },
    ],
  },
  {
    id: 'gestures',
    label: 'Gestures',
    icon: Hand,
    emojis: [
      { char: '👍', keywords: 'thumbs up like yes ok' },
      { char: '👎', keywords: 'thumbs down no' },
      { char: '👏', keywords: 'clap applause bravo' },
      { char: '🙌', keywords: 'hands celebrate hooray' },
      { char: '🤝', keywords: 'handshake deal agree' },
      { char: '🙏', keywords: 'please thanks pray' },
      { char: '🫶', keywords: 'heart hands love' },
      { char: '✌️', keywords: 'peace victory' },
      { char: '🤞', keywords: 'fingers crossed luck' },
      { char: '💪', keywords: 'strong muscle flex' },
      { char: '👋', keywords: 'wave hi hello bye' },
      { char: '👀', keywords: 'eyes look watching' },
    ],
  },
  {
    id: 'celebration',
    label: 'Celebration & Hearts',
    icon: Sparkles,
    emojis: [
      { char: '❤️', keywords: 'heart love red' },
      { char: '🧡', keywords: 'orange heart' },
      { char: '💛', keywords: 'yellow heart' },
      { char: '💚', keywords: 'green heart' },
      { char: '💙', keywords: 'blue heart' },
      { char: '💜', keywords: 'purple heart' },
      { char: '🔥', keywords: 'fire hot lit' },
      { char: '✨', keywords: 'sparkles magic ai' },
      { char: '🎉', keywords: 'party tada confetti' },
      { char: '🎊', keywords: 'confetti celebrate' },
      { char: '🚀', keywords: 'rocket ship launch' },
      { char: '🏆', keywords: 'trophy win award' },
      { char: '💯', keywords: '100 percent perfect' },
      { char: '⭐', keywords: 'star favorite' },
    ],
  },
  {
    id: 'work',
    label: 'Work & Tech',
    icon: Laptop,
    emojis: [
      { char: '💻', keywords: 'laptop computer code' },
      { char: '📱', keywords: 'phone mobile' },
      { char: '📌', keywords: 'pin note' },
      { char: '📝', keywords: 'memo note write' },
      { char: '📅', keywords: 'calendar date meeting' },
      { char: '💡', keywords: 'idea bulb' },
      { char: '☕', keywords: 'coffee break' },
      { char: '🎯', keywords: 'target goal' },
      { char: '🔔', keywords: 'bell notification' },
      { char: '📎', keywords: 'paperclip attach' },
      { char: '🔒', keywords: 'lock security' },
      { char: '📊', keywords: 'chart data' },
    ],
  },
  {
    id: 'symbols',
    label: 'Symbols',
    icon: Hash,
    emojis: [
      { char: '✅', keywords: 'check done yes' },
      { char: '❌', keywords: 'cross no cancel' },
      { char: '⚠️', keywords: 'warning alert' },
      { char: '❓', keywords: 'question help' },
      { char: '❗', keywords: 'exclamation important' },
      { char: '⚡', keywords: 'lightning fast' },
      { char: '➕', keywords: 'plus add' },
      { char: '➡️', keywords: 'arrow next' },
    ],
  },
];

const RECENT_KEY = 'connectors_recent_emojis';

function getRecent(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    return raw ? JSON.parse(raw) : ['😂', '👍', '❤️', '🔥', '🎉', '🚀', '👀', '💯', '💡', '✅', '🙌', '✨'];
  } catch {
    return ['😂', '👍', '❤️', '🔥', '🎉', '🚀'];
  }
}

export const EmojiPickerPopover: React.FC<Props> = ({ onSelect, style }) => {
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState<string>('recent');
  const [recent, setRecent] = useState<string[]>(getRecent);

  const pick = (char: string) => {
    const next = [char, ...recent.filter((e) => e !== char)].slice(0, 18);
    setRecent(next);
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota
    }
    onSelect(char);
  };

  const q = search.trim().toLowerCase();
  const searchMatches = q
    ? CATEGORIES.flatMap((c) => c.emojis).filter((e) => e.keywords.includes(q) || e.char === q)
    : [];

  const activeCategory = CATEGORIES.find((c) => c.id === activeTab);

  return (
    <div
      className="card"
      onClick={(e) => e.stopPropagation()}
      style={{
        width: 300,
        borderRadius: 12,
        boxShadow: 'var(--shadow-lg)',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        zIndex: 50,
        ...style,
      }}
    >
      {/* Search Bar */}
      <div style={{ padding: '10px 10px 8px', borderBottom: '1px solid var(--border-subtle)' }}>
        <div style={{ position: 'relative' }}>
          <Search size={14} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--text-muted)' }} />
          <input
            autoFocus
            className="input"
            placeholder="Find something fun"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ paddingLeft: 30, paddingTop: 6, paddingBottom: 6, fontSize: 13 }}
          />
        </div>
      </div>

      {/* Emoji Grid */}
      <div style={{ padding: '10px 12px', height: 210, overflowY: 'auto' }}>
        {q ? (
          <>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 8 }}>
              Search results ({searchMatches.length})
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 4 }}>
              {searchMatches.map((e, i) => (
                <button
                  key={`${e.char}-${i}`}
                  type="button"
                  className="hover-emoji-btn"
                  style={{ width: 38, height: 38, fontSize: 21 }}
                  onClick={() => pick(e.char)}
                >
                  {e.char}
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 8 }}>
              {activeTab === 'recent' ? 'Recent' : activeCategory?.label}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 4 }}>
              {(activeTab === 'recent' ? recent : activeCategory?.emojis.map((e) => e.char) || []).map((char, i) => (
                <button
                  key={`${char}-${i}`}
                  type="button"
                  className="hover-emoji-btn"
                  style={{ width: 38, height: 38, fontSize: 21 }}
                  onClick={() => pick(char)}
                >
                  {char}
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Bottom Category Tabs (Teams-style) */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-around',
          padding: '6px 8px',
          borderTop: '1px solid var(--border-subtle)',
          background: 'var(--bg-subtle)',
        }}
      >
        <button
          type="button"
          className="btn-icon"
          onClick={() => {
            setSearch('');
            setActiveTab('recent');
          }}
          style={{
            width: 34,
            height: 30,
            background: activeTab === 'recent' && !q ? 'var(--bg-active)' : 'transparent',
            color: activeTab === 'recent' && !q ? 'var(--brand-primary)' : 'var(--text-secondary)',
          }}
          title="Recent"
        >
          <Clock size={16} />
        </button>
        {CATEGORIES.map((cat) => {
          const Icon = cat.icon;
          const isAct = activeTab === cat.id && !q;
          return (
            <button
              key={cat.id}
              type="button"
              className="btn-icon"
              onClick={() => {
                setSearch('');
                setActiveTab(cat.id);
              }}
              style={{
                width: 34,
                height: 30,
                background: isAct ? 'var(--bg-active)' : 'transparent',
                color: isAct ? 'var(--brand-primary)' : 'var(--text-secondary)',
              }}
              title={cat.label}
            >
              <Icon size={16} />
            </button>
          );
        })}
      </div>
    </div>
  );
};
