import React, { useState } from 'react';
import { Clock, Smile, Hand, Sparkles, Laptop, Hash, Coffee, Globe, Search } from 'lucide-react';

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
    label: 'Smileys & Emotion',
    icon: Smile,
    emojis: [
      { char: '😀', keywords: 'grin happy smile' },
      { char: '😃', keywords: 'smile happy big' },
      { char: '😄', keywords: 'smile laugh happy' },
      { char: '😁', keywords: 'grin teeth happy' },
      { char: '😆', keywords: 'laugh haha lol' },
      { char: '😅', keywords: 'sweat nervous laugh' },
      { char: '😂', keywords: 'laugh joy lol tears' },
      { char: '🤣', keywords: 'rofl laugh floor' },
      { char: '😊', keywords: 'blush smile warm' },
      { char: '😇', keywords: 'angel innocent halo' },
      { char: '🙂', keywords: 'slight smile ok' },
      { char: '🙃', keywords: 'upside down silly' },
      { char: '😉', keywords: 'wink flirt' },
      { char: '😌', keywords: 'relieved calm peaceful' },
      { char: '😍', keywords: 'love heart eyes' },
      { char: '🥰', keywords: 'love hearts smiling' },
      { char: '🤩', keywords: 'star wow excited' },
      { char: '🥳', keywords: 'party celebrate birthday' },
      { char: '😎', keywords: 'cool sunglasses' },
      { char: '🤓', keywords: 'nerd glasses smart' },
      { char: '🧐', keywords: 'monocle inspect curious' },
      { char: '🤔', keywords: 'think hmm question' },
      { char: '🤨', keywords: 'eyebrow skeptical' },
      { char: '😐', keywords: 'neutral meh' },
      { char: '😑', keywords: 'expressionless blank' },
      { char: '🙄', keywords: 'eye roll whatever' },
      { char: '😮', keywords: 'wow surprised open' },
      { char: '🤯', keywords: 'mind blown shocked' },
      { char: '😳', keywords: 'flushed embarrassed' },
      { char: '🥺', keywords: 'pleading puppy eyes' },
      { char: '😢', keywords: 'sad cry tear' },
      { char: '😭', keywords: 'sob cry loud' },
      { char: '😤', keywords: 'huff frustrated' },
      { char: '😡', keywords: 'angry mad' },
      { char: '🫡', keywords: 'salute respect yes sir' },
      { char: '🫠', keywords: 'melting hot' },
      { char: '😴', keywords: 'sleep tired zzz' },
      { char: '🤒', keywords: 'sick fever' },
    ],
  },
  {
    id: 'gestures',
    label: 'Gestures & People',
    icon: Hand,
    emojis: [
      { char: '👍', keywords: 'thumbs up like yes ok' },
      { char: '👎', keywords: 'thumbs down no dislike' },
      { char: '👌', keywords: 'ok perfect' },
      { char: '🤌', keywords: 'pinched fingers' },
      { char: '✌️', keywords: 'peace victory two' },
      { char: '🤞', keywords: 'fingers crossed luck' },
      { char: '🫰', keywords: 'finger heart snap' },
      { char: '🤟', keywords: 'love you sign' },
      { char: '🤘', keywords: 'rock on' },
      { char: '👏', keywords: 'clap applause bravo' },
      { char: '🙌', keywords: 'hands celebrate hooray' },
      { char: '🫶', keywords: 'heart hands love' },
      { char: '🤝', keywords: 'handshake deal agree' },
      { char: '🙏', keywords: 'please thanks pray namaste' },
      { char: '💪', keywords: 'strong muscle flex' },
      { char: '👋', keywords: 'wave hi hello bye' },
      { char: '✋', keywords: 'stop high five hand' },
      { char: '☝️', keywords: 'point up one' },
      { char: '👇', keywords: 'point down below' },
      { char: '👉', keywords: 'point right' },
      { char: '👀', keywords: 'eyes look watching' },
      { char: '🧠', keywords: 'brain smart think' },
      { char: '🙋', keywords: 'raise hand question' },
      { char: '🤷', keywords: 'shrug dunno' },
      { char: '🤦', keywords: 'facepalm' },
    ],
  },
  {
    id: 'celebration',
    label: 'Hearts & Celebration',
    icon: Sparkles,
    emojis: [
      { char: '❤️', keywords: 'heart love red' },
      { char: '🩷', keywords: 'pink heart love' },
      { char: '🧡', keywords: 'orange heart' },
      { char: '💛', keywords: 'yellow heart' },
      { char: '💚', keywords: 'green heart' },
      { char: '🩵', keywords: 'light blue heart' },
      { char: '💙', keywords: 'blue heart' },
      { char: '💜', keywords: 'purple heart' },
      { char: '🖤', keywords: 'black heart' },
      { char: '🤍', keywords: 'white heart' },
      { char: '💔', keywords: 'broken heart' },
      { char: '💖', keywords: 'sparkling heart' },
      { char: '🔥', keywords: 'fire hot lit' },
      { char: '✨', keywords: 'sparkles magic ai' },
      { char: '🎉', keywords: 'party tada confetti' },
      { char: '🎊', keywords: 'confetti celebrate' },
      { char: '🎈', keywords: 'balloon party' },
      { char: '🎁', keywords: 'gift present' },
      { char: '🚀', keywords: 'rocket ship launch' },
      { char: '🏆', keywords: 'trophy win award' },
      { char: '🥇', keywords: 'gold medal first' },
      { char: '🎯', keywords: 'target goal bullseye' },
      { char: '💯', keywords: '100 percent perfect' },
      { char: '⭐', keywords: 'star favorite' },
      { char: '🌟', keywords: 'glowing star' },
    ],
  },
  {
    id: 'work',
    label: 'Work & Tech',
    icon: Laptop,
    emojis: [
      { char: '💻', keywords: 'laptop computer code' },
      { char: '🖥️', keywords: 'desktop monitor screen' },
      { char: '📱', keywords: 'phone mobile' },
      { char: '⌨️', keywords: 'keyboard type' },
      { char: '🖱️', keywords: 'mouse click' },
      { char: '📌', keywords: 'pin note' },
      { char: '📍', keywords: 'location pin' },
      { char: '📝', keywords: 'memo note write' },
      { char: '📅', keywords: 'calendar date meeting' },
      { char: '⏰', keywords: 'alarm clock time' },
      { char: '⏳', keywords: 'hourglass wait loading' },
      { char: '💡', keywords: 'idea bulb' },
      { char: '🔍', keywords: 'search find magnifying' },
      { char: '🔔', keywords: 'bell notification' },
      { char: '📎', keywords: 'paperclip attach' },
      { char: '📁', keywords: 'folder file' },
      { char: '🔒', keywords: 'lock security encrypted' },
      { char: '🔑', keywords: 'key password' },
      { char: '📊', keywords: 'chart data analytics' },
      { char: '📈', keywords: 'chart up growth' },
      { char: '🛠️', keywords: 'tools fix build' },
      { char: '⚙️', keywords: 'settings gear' },
      { char: '🐛', keywords: 'bug issue' },
    ],
  },
  {
    id: 'food',
    label: 'Food & Break',
    icon: Coffee,
    emojis: [
      { char: '☕', keywords: 'coffee break morning' },
      { char: '🍵', keywords: 'tea green tea' },
      { char: '🥤', keywords: 'drink soda' },
      { char: '🍕', keywords: 'pizza lunch' },
      { char: '🍔', keywords: 'burger food' },
      { char: '🍰', keywords: 'cake birthday dessert' },
      { char: '🍩', keywords: 'donut sweet' },
      { char: '🍎', keywords: 'apple fruit' },
      { char: '🍻', keywords: 'cheers beer' },
      { char: '🥂', keywords: 'toast champagne celebrate' },
    ],
  },
  {
    id: 'nature',
    label: 'Weather & Travel',
    icon: Globe,
    emojis: [
      { char: '☀️', keywords: 'sun sunny morning' },
      { char: '🌙', keywords: 'moon night' },
      { char: '🌈', keywords: 'rainbow' },
      { char: '🌊', keywords: 'wave ocean' },
      { char: '🌸', keywords: 'flower blossom' },
      { char: '🌿', keywords: 'leaf green' },
      { char: '✈️', keywords: 'plane flight travel' },
      { char: '🚗', keywords: 'car drive' },
      { char: '🏠', keywords: 'home wfh' },
      { char: '🏢', keywords: 'office building' },
    ],
  },
  {
    id: 'symbols',
    label: 'Symbols & Status',
    icon: Hash,
    emojis: [
      { char: '✅', keywords: 'check done yes' },
      { char: '❌', keywords: 'cross no cancel' },
      { char: '☑️', keywords: 'checkbox done' },
      { char: '⚠️', keywords: 'warning alert' },
      { char: '🚫', keywords: 'stop forbidden block' },
      { char: '❓', keywords: 'question help' },
      { char: '❗', keywords: 'exclamation important' },
      { char: '⚡', keywords: 'lightning fast' },
      { char: '💬', keywords: 'chat bubble message' },
      { char: '🟢', keywords: 'green online' },
      { char: '🟡', keywords: 'yellow away' },
      { char: '🔴', keywords: 'red busy' },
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
