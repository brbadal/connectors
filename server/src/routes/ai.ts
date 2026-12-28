import { Router } from 'express';
import { db } from '../db/database.js';
import { requireAuth, type AuthenticatedRequest } from '../utils/auth.js';

const router = Router();
router.use(requireAuth);

const TRANSLATIONS: Record<string, Record<string, string>> = {
  spanish: {
    prefix: '[ES]',
    phrases: 'Gracias por la actualización. Revisemos esto en nuestra próxima reunión.',
  },
  french: {
    prefix: '[FR]',
    phrases: 'Merci pour la mise à jour. Faisons le point lors de notre prochaine réunion.',
  },
  german: {
    prefix: '[DE]',
    phrases: 'Danke für das Update. Lassen Sie uns das im nächsten Meeting besprechen.',
  },
  hindi: {
    prefix: '[HI]',
    phrases: 'अपडेट के लिए धन्यवाद। आइए अपनी अगली मीटिंग में इस पर चर्चा करें।',
  },
  japanese: {
    prefix: '[JA]',
    phrases: 'アップデートありがとうございます。次のミーティングで確認しましょう。',
  },
};

function extractActionItems(texts: string[]): string[] {
  const actionKeywords = /\b(will|need to|please|let's|let us|remember|review|upload|finalize|schedule|test|fix|share|check|send)\b/i;
  const items: string[] = [];
  for (const t of texts) {
    const sentences = t.split(/[.!?]+/).map((s) => s.trim()).filter(Boolean);
    for (const s of sentences) {
      if (actionKeywords.test(s) && s.length > 12) {
        items.push(s.charAt(0).toUpperCase() + s.slice(1));
      }
    }
  }
  return Array.from(new Set(items)).slice(0, 6);
}

router.post('/rewrite', (req: AuthenticatedRequest, res) => {
  const { text, tone } = req.body as { text?: string; tone?: 'professional' | 'friendly' | 'concise' | 'expand' };
  const input = (text || '').trim();
  if (!input) {
    res.status(400).json({ error: 'Text is required' });
    return;
  }

  let result = input;
  const clean = input.replace(/^(hey|hi|yo)\s+/i, '');
  switch (tone) {
    case 'professional':
      result = `Hello team — ${clean.charAt(0).toLowerCase() + clean.slice(1)}${/[.!?]$/.test(clean) ? '' : '.'} Please let me know if you have any questions.`;
      break;
    case 'friendly':
      result = `Hey! 😊 ${clean}${/[.!?]$/.test(clean) ? '' : '!'} Let me know what you think!`;
      break;
    case 'concise':
      result = clean.split(/,\s*/)[0].trim();
      if (!/[.!?]$/.test(result)) result += '.';
      break;
    case 'expand':
      result = `${input}${/[.!?]$/.test(input) ? '' : '.'} I wanted to share this update so everyone stays aligned on next steps and timelines. Happy to jump on a quick call if helpful.`;
      break;
    default:
      result = input;
  }

  res.json({ rewritten: result, tone: tone || 'professional' });
});

router.post('/translate', (req: AuthenticatedRequest, res) => {
  const { text, targetLanguage } = req.body as { text?: string; targetLanguage?: string };
  const input = (text || '').trim();
  const lang = (targetLanguage || 'spanish').toLowerCase();
  if (!input) {
    res.status(400).json({ error: 'Text is required' });
    return;
  }

  const dict = TRANSLATIONS[lang] || TRANSLATIONS.spanish;
  // Simple word-level + contextual translation fallback
  const wordMap: Record<string, Record<string, string>> = {
    spanish: { hello: 'hola', hi: 'hola', thanks: 'gracias', meeting: 'reunión', team: 'equipo', ready: 'listo', call: 'llamada', please: 'por favor', great: 'genial' },
    french: { hello: 'bonjour', hi: 'salut', thanks: 'merci', meeting: 'réunion', team: 'équipe', ready: 'prêt', call: 'appel', please: 's’il vous plaît', great: 'super' },
    german: { hello: 'hallo', hi: 'hallo', thanks: 'danke', meeting: 'Meeting', team: 'Team', ready: 'bereit', call: 'Anruf', please: 'bitte', great: 'großartig' },
    hindi: { hello: 'नमस्ते', hi: 'नमस्ते', thanks: 'धन्यवाद', meeting: 'मीटिंग', team: 'टीम', ready: 'तैयार', call: 'कॉल', please: 'कृपया', great: 'बढ़िया' },
    japanese: { hello: 'こんにちは', hi: 'こんにちは', thanks: 'ありがとう', meeting: '会議', team: 'チーム', ready: '準備完了', call: '通話', please: 'お願いします', great: '素晴らしい' },
  };

  const map = wordMap[lang] || {};
  let translatedWords = input
    .split(/\s+/)
    .map((w) => {
      const stripped = w.toLowerCase().replace(/[^a-z]/g, '');
      return map[stripped] || w;
    })
    .join(' ');

  if (translatedWords.toLowerCase() === input.toLowerCase()) {
    translatedWords = `${dict.prefix} ${input} — (${dict.phrases})`;
  } else {
    translatedWords = `${dict.prefix} ${translatedWords}`;
  }

  res.json({ translated: translatedWords, targetLanguage: lang });
});

router.post('/suggest', (req: AuthenticatedRequest, res) => {
  const { conversationId, channelId } = req.body as { conversationId?: string; channelId?: string };
  let lastMsg = '';
  if (conversationId) {
    const row = db
      .prepare('SELECT content FROM messages WHERE conversation_id = ? AND is_deleted = 0 ORDER BY created_at DESC LIMIT 1')
      .get(conversationId) as { content: string } | undefined;
    lastMsg = row?.content || '';
  } else if (channelId) {
    const row = db
      .prepare('SELECT content FROM messages WHERE channel_id = ? AND is_deleted = 0 ORDER BY created_at DESC LIMIT 1')
      .get(channelId) as { content: string } | undefined;
    lastMsg = row?.content || '';
  }

  let suggestions = [
    'Sounds good, let’s move forward!',
    'Thanks for the update — reviewing now.',
    'Can we hop on a quick 5-minute call to align?',
  ];

  if (/call|meeting|sync|standup/i.test(lastMsg)) {
    suggestions = [
      'I’m free now — starting a quick video call!',
      'Works for me, see you in the meeting.',
      'Can we push this by 15 minutes?',
    ];
  } else if (/review|design|check|file|spec/i.test(lastMsg)) {
    suggestions = [
      'Looks great! Just left a few notes.',
      'Approved from my side — ready to ship.',
      'I’ll review the latest version shortly.',
    ];
  }

  res.json({ suggestions });
});

router.post('/summarize', (req: AuthenticatedRequest, res) => {
  const { conversationId, channelId } = req.body as { conversationId?: string; channelId?: string };
  const rows = (
    conversationId
      ? db
          .prepare(
            `SELECT m.content, u.name as sender_name FROM messages m JOIN users u ON u.id = m.sender_id
             WHERE m.conversation_id = ? AND m.is_deleted = 0 ORDER BY m.created_at DESC LIMIT 40`
          )
          .all(conversationId)
      : db
          .prepare(
            `SELECT m.content, u.name as sender_name FROM messages m JOIN users u ON u.id = m.sender_id
             WHERE m.channel_id = ? AND m.is_deleted = 0 ORDER BY m.created_at DESC LIMIT 40`
          )
          .all(channelId || '')
  ) as Array<{ content: string; sender_name: string }>;

  if (rows.length === 0) {
    res.json({
      summary: 'No messages to summarize yet.',
      actionItems: [],
      participants: [],
      messageCount: 0,
    });
    return;
  }

  const ordered = [...rows].reverse();
  const participants = Array.from(new Set(ordered.map((r) => r.sender_name)));
  const texts = ordered.map((r) => r.content).filter(Boolean);
  const actionItems = extractActionItems(texts);
  const keyPoints = ordered.slice(-4).map((r) => `• ${r.sender_name}: ${r.content.slice(0, 120)}${r.content.length > 120 ? '...' : ''}`);

  const summary = `Discussion between ${participants.join(', ')} (${ordered.length} messages analyzed).\n\nKey highlights:\n${keyPoints.join('\n')}`;

  res.json({
    summary,
    actionItems,
    participants,
    messageCount: ordered.length,
  });
});

router.post('/meeting-notes', (req: AuthenticatedRequest, res) => {
  const { title, chatMessages, participants } = req.body as {
    title?: string;
    chatMessages?: Array<{ sender: string; text: string }>;
    participants?: string[];
  };

  const msgs = chatMessages || [];
  const actions = extractActionItems(msgs.map((m) => m.text));
  const notes = [
    `# Meeting Notes: ${title || 'Connectors Sync'}`,
    `Date: ${new Date().toLocaleDateString()}`,
    `Participants: ${(participants || []).join(', ') || 'Team Members'}`,
    '',
    '## Key Discussion Points',
    ...(msgs.length > 0
      ? msgs.slice(-6).map((m) => `- **${m.sender}**: ${m.text}`)
      : ['- Reviewed project milestones, live collaboration status, and next deliverables.']),
    '',
    '## Extracted Action Items',
    ...(actions.length > 0
      ? actions.map((a) => `- [ ] ${a}`)
      : ['- [ ] Follow up with team on open items in Connectors chat']),
  ].join('\n');

  res.json({ notes, actionItems: actions });
});

router.get('/search', (req: AuthenticatedRequest, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  if (!q) {
    res.json({ results: [] });
    return;
  }
  const tokens = q.split(/\s+/).filter((t) => t.length > 1);
  const rows = db
    .prepare(
      `SELECT m.id, m.content, m.conversation_id, m.channel_id, m.created_at, u.name as sender_name, u.avatar_color
       FROM messages m
       JOIN users u ON u.id = m.sender_id
       WHERE m.is_deleted = 0
       ORDER BY m.created_at DESC LIMIT 200`
    )
    .all() as Array<Record<string, unknown>>;

  const scored = rows
    .map((r) => {
      const content = String(r.content || '').toLowerCase();
      let score = 0;
      if (content.includes(q)) score += 5;
      for (const tok of tokens) {
        if (content.includes(tok)) score += 2;
      }
      return { ...r, score };
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 15);

  res.json({ results: scored });
});

export default router;
