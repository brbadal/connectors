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

function stripCodeFences(input: string): string {
  return input.replace(/```[a-zA-Z0-9_-]*\n?/g, '').replace(/```/g, '').trim();
}

function extractActionItems(texts: string[]): string[] {
  const actionKeywords = /\b(will|need to|please|let's|let us|remember|review|upload|finalize|schedule|test|fix|share|check|send|complete|update)\b/i;
  const items: string[] = [];
  for (const raw of texts) {
    const lines = stripCodeFences(raw).split(/\r?\n/);
    for (const line of lines) {
      const noUrl = line.replace(/https?:\/\/[^\s]+/gi, '').replace(/\s+/g, ' ').trim();
      const parts = noUrl.split(/[.!?](?:\s|$)/).map((s) => s.trim()).filter(Boolean);
      for (const s of parts) {
        if (actionKeywords.test(s) && s.length > 10 && !/^\d+:\s*#\d+/.test(s)) {
          const clean = s.replace(/^<<\s*/, '').trim();
          const short = clean.length > 110 ? `${clean.slice(0, 107)}...` : clean;
          items.push(short.charAt(0).toUpperCase() + short.slice(1));
        }
      }
    }
  }
  return Array.from(new Set(items)).slice(0, 6);
}

function fixGrammarAndSpelling(input: string): string {
  const contractions: Array<[RegExp, string]> = [
    [/\bi\b/g, 'I'],
    [/\bim\b/gi, "I'm"],
    [/\bive\b/gi, "I've"],
    [/\bill\b/gi, "I'll"],
    [/\bdont\b/gi, "don't"],
    [/\bcant\b/gi, "can't"],
    [/\bwont\b/gi, "won't"],
    [/\bdidnt\b/gi, "didn't"],
    [/\bdoesnt\b/gi, "doesn't"],
    [/\bisnt\b/gi, "isn't"],
    [/\barent\b/gi, "aren't"],
    [/\bwasnt\b/gi, "wasn't"],
    [/\bwerent\b/gi, "weren't"],
    [/\bhavent\b/gi, "haven't"],
    [/\bhasnt\b/gi, "hasn't"],
    [/\bshouldnt\b/gi, "shouldn't"],
    [/\bcouldnt\b/gi, "couldn't"],
    [/\bwouldnt\b/gi, "wouldn't"],
    [/\byoure\b/gi, "you're"],
    [/\btheyre\b/gi, "they're"],
    [/\bsended\b/gi, 'sent'],
    [/\bgoed\b/gi, 'went'],
    [/\bteh\b/gi, 'the'],
    [/\brecieve\b/gi, 'receive'],
    [/\brecieved\b/gi, 'received'],
    [/\bseperate\b/gi, 'separate'],
    [/\bdefinately\b/gi, 'definitely'],
    [/\btommorow\b/gi, 'tomorrow'],
    [/\badress\b/gi, 'address'],
    [/\boccured\b/gi, 'occurred'],
    [/\buntill\b/gi, 'until'],
    [/\bwich\b/gi, 'which'],
    [/\bbecuase\b/gi, 'because'],
    [/\bthx\b/gi, 'thanks'],
    [/\bpls\b/gi, 'please'],
    [/\bplz\b/gi, 'please'],
    [/\bu\b/gi, 'you'],
    [/\bur\b/gi, 'your'],
    [/\bmsg\b/gi, 'message'],
  ];

  let out = input.trim().replace(/\s+/g, ' ');
  for (const [pattern, replacement] of contractions) {
    out = out.replace(pattern, replacement);
  }
  out = out.charAt(0).toUpperCase() + out.slice(1);
  if (!/[.!?]$/.test(out)) out += '.';
  return out;
}

router.post('/rewrite', (req: AuthenticatedRequest, res) => {
  const { text, tone } = req.body as {
    text?: string;
    tone?: 'professional' | 'friendly' | 'concise' | 'expand' | 'grammar';
  };
  const input = (text || '').trim();
  if (!input) {
    res.status(400).json({ error: 'Text is required' });
    return;
  }

  let result = input;
  const fixed = fixGrammarAndSpelling(input);
  const clean = fixed.replace(/^(hey|hi|yo)[,!\s]+/i, '');

  switch (tone) {
    case 'grammar':
      result = fixed;
      break;
    case 'professional':
      result = clean.charAt(0).toUpperCase() + clean.slice(1);
      break;
    case 'friendly':
      result = `Hey! 😊 ${clean.replace(/\.$/, '')}!`;
      break;
    case 'concise': {
      const stripped = clean
        .replace(/\b(just wanted to|i wanted to|basically|actually|kind of|sort of|in order to)\b/gi, '')
        .replace(/\s+/g, ' ')
        .trim();
      const firstSentence = stripped.split(/[.!?]+/)[0].trim();
      result = firstSentence.charAt(0).toUpperCase() + firstSentence.slice(1);
      if (result.length > 90) {
        result = `${result.slice(0, 87).replace(/\s+\S*$/, '')}...`;
      } else if (!/[.!?]$/.test(result)) {
        result += '.';
      }
      break;
    }
    case 'expand':
      result = `${fixed} Let me know if you need any more details or want to hop on a quick call.`;
      break;
    default:
      result = fixed;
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

router.post('/suggest', async (req: AuthenticatedRequest, res) => {
  const { conversationId, channelId, lastMessage, draft } = req.body as {
    conversationId?: string;
    channelId?: string;
    lastMessage?: string;
    draft?: string;
  };
  let lastMsg = (lastMessage || '').trim();
  if (!lastMsg && conversationId) {
    const row = await db.get<{ content: string }>(
      'SELECT content FROM messages WHERE conversation_id = ? AND is_deleted = 0 ORDER BY created_at DESC LIMIT 1',
      conversationId
    );
    lastMsg = row?.content || '';
  } else if (!lastMsg && channelId) {
    const row = await db.get<{ content: string }>(
      'SELECT content FROM messages WHERE channel_id = ? AND is_deleted = 0 ORDER BY created_at DESC LIMIT 1',
      channelId
    );
    lastMsg = row?.content || '';
  }

  let suggestions = ['Sounds good!', 'Got it, thanks!', 'On it 👍'];

  if (draft && draft.trim().length > 2) {
    const d = fixGrammarAndSpelling(draft);
    suggestions = [
      d,
      `${d.replace(/\.$/, '')} — let me know!`,
      'Sounds good, thanks!',
    ];
  } else if (/^(hi|hey|hello|good morning|good afternoon)\b/i.test(lastMsg)) {
    suggestions = ['Hey! How can I help?', 'Hi there 👋', 'Good! How about you?'];
  } else if (/how are you|how's it going|how r u/i.test(lastMsg)) {
    suggestions = ['Doing great, thanks!', 'All good here, you?', 'Great! Ready when you are.'];
  } else if (/free|available|time|when|schedule|tomorrow|today/i.test(lastMsg)) {
    suggestions = ['Yes, I’m free now.', 'Give me 10 mins.', 'Let’s connect later today.'];
  } else if (/call|meeting|sync|standup|join/i.test(lastMsg)) {
    suggestions = ['Joining now!', 'Give me 2 mins.', 'Can we reschedule?'];
  } else if (/thank|thx|appreciate/i.test(lastMsg)) {
    suggestions = ['You’re welcome!', 'Happy to help!', 'Anytime 👍'];
  } else if (/error|issue|bug|not working|problem|fail|fix/i.test(lastMsg)) {
    suggestions = ['Checking it now.', 'Can you share a screenshot?', 'Fixed — please retry!'];
  } else if (/review|design|check|file|image|photo|send|share|test/i.test(lastMsg)) {
    suggestions = ['Looks good!', 'Checking now.', 'Done, please check.'];
  } else if (/\?$/.test(lastMsg)) {
    suggestions = ['Yes, sounds good!', 'Not yet, checking now.', 'Let me confirm shortly.'];
  }

  res.json({ suggestions });
});

router.post('/summarize', async (req: AuthenticatedRequest, res) => {
  const { conversationId, channelId, messages: clientMessages, pinnedTexts, pinnedItems, docs: clientDocs } = req.body as {
    conversationId?: string;
    channelId?: string;
    messages?: Array<{ id?: string; sender: string; content: string; createdAt?: string }>;
    pinnedTexts?: string[];
    pinnedItems?: Array<{ id?: string; sender: string; text: string; createdAt?: string }>;
    docs?: Array<{ name: string; url: string; downloadUrl?: string; senderName?: string; createdAt?: string }>;
  };

  let ordered: Array<{ id?: string; content: string; sender_name: string; created_at?: string }> = [];

  if (Array.isArray(clientMessages) && clientMessages.length > 0) {
    ordered = clientMessages
      .filter((m) => m.content && !m.content.startsWith('E2EE1:') && !m.content.includes('"alg":"ECDH-AES-GCM"'))
      .slice(-200)
      .map((m) => ({ id: m.id, sender_name: m.sender || 'Member', content: m.content, created_at: m.createdAt }));
  } else {
    const rows = conversationId
      ? await db.all<{ id: string; content: string; sender_name: string; created_at: string }>(
          `SELECT m.id, m.content, m.created_at, u.name as sender_name FROM messages m JOIN users u ON u.id = m.sender_id
           WHERE m.conversation_id = ? AND m.is_deleted = 0 ORDER BY m.created_at DESC LIMIT 200`,
          conversationId
        )
      : await db.all<{ id: string; content: string; sender_name: string; created_at: string }>(
          `SELECT m.id, m.content, m.created_at, u.name as sender_name FROM messages m JOIN users u ON u.id = m.sender_id
           WHERE m.channel_id = ? AND m.is_deleted = 0 ORDER BY m.created_at DESC LIMIT 200`,
          channelId || ''
        );

    ordered = [...rows]
      .reverse()
      .filter((r) => r.content && !r.content.startsWith('E2EE1:') && !r.content.includes('"alg":"ECDH-AES-GCM"'));
  }

  let docs = Array.isArray(clientDocs) ? clientDocs : [];
  if (docs.length === 0 && (conversationId || channelId)) {
    const fileRows = conversationId
      ? await db.all<{ id: string; original_name: string; created_at: string; uploader_name: string }>(
          `SELECT f.id, f.original_name, f.created_at, u.name as uploader_name
           FROM files f JOIN users u ON u.id = f.uploaded_by
           WHERE f.conversation_id = ? ORDER BY f.created_at DESC LIMIT 30`,
          conversationId
        )
      : await db.all<{ id: string; original_name: string; created_at: string; uploader_name: string }>(
          `SELECT f.id, f.original_name, f.created_at, u.name as uploader_name
           FROM files f JOIN users u ON u.id = f.uploaded_by
           WHERE f.channel_id = ? ORDER BY f.created_at DESC LIMIT 30`,
          channelId || ''
        );
    docs = fileRows.map((f) => ({
      name: f.original_name,
      url: `/api/files/${f.id}/preview`,
      downloadUrl: `/api/files/${f.id}/download`,
      senderName: f.uploader_name,
      createdAt: f.created_at,
    }));
  }

  if (ordered.length === 0 && docs.length === 0) {
    res.json({
      summary: 'No readable messages to summarize yet.',
      actionItems: [],
      links: [],
      ticketsAndFeedback: [],
      notes: [],
      docs: [],
      participants: [],
      messageCount: 0,
    });
    return;
  }

  const participants = Array.from(new Set(ordered.map((r) => r.sender_name)));
  const texts = ordered.map((r) => r.content).filter(Boolean);
  const actionItems = extractActionItems(texts);
  const meaningfulMsgs = ordered.filter((r) => {
    const clean = stripCodeFences(r.content).replace(/https?:\/\/[^\s]+/gi, '').trim();
    return clean.length >= 12;
  });
  const keyPointsSource = meaningfulMsgs.length > 0 ? meaningfulMsgs : ordered;
  const keyPoints = Array.from(
    new Set(
      keyPointsSource.slice(-5).map((r) => {
        const clean = stripCodeFences(r.content).replace(/https?:\/\/[^\s]+/gi, '').replace(/\s+/g, ' ').trim();
        const textPart = clean || r.content.trim();
        return `• ${r.sender_name}: ${textPart.slice(0, 100)}${textPart.length > 100 ? '...' : ''}`;
      })
    )
  );

  // Extract URLs / Links (from all messages + pinned items)
  const links: Array<{ url: string; sender: string; context: string; messageId?: string; createdAt?: string }> = [];
  const seenUrls = new Set<string>();
  const urlRegex = /https?:\/\/[^\s<>"')`]+/gi;
  for (const r of ordered) {
    const matches = r.content.match(urlRegex);
    if (matches) {
      for (const u of matches) {
        if (!seenUrls.has(u)) {
          seenUrls.add(u);
          links.push({
            url: u,
            sender: r.sender_name,
            context: stripCodeFences(r.content).replace(urlRegex, '').replace(/\s+/g, ' ').trim().slice(0, 90),
            messageId: r.id,
            createdAt: r.created_at,
          });
        }
      }
    }
  }

  // Extract DD Tickets, Bugs, & Feedback (including clickable URLs!)
  const ticketsAndFeedback: Array<{ sender: string; text: string; tag: string; urls: string[]; messageId?: string; createdAt?: string }> = [];
  const ticketRegex = /\b([A-Z]{2,6}-\d+|#\d{2,6}|ticket|dd\s*ticket|jira|bug|issue|feedback|blocker|error|fix)\b/i;
  for (const r of ordered) {
    const m = r.content.match(ticketRegex);
    if (m) {
      const rawTag = m[1].toUpperCase();
      const tag = /^[A-Z]{2,6}-\d+$/.test(rawTag) || rawTag.startsWith('#') ? rawTag : /feedback/i.test(rawTag) ? 'Feedback' : 'Ticket / Issue';
      const urls = Array.from(new Set(r.content.match(urlRegex) || []));
      const cleanText = stripCodeFences(r.content).replace(/https?:\/\/[^\s]+/gi, '').replace(/\s+/g, ' ').trim();
      ticketsAndFeedback.push({
        sender: r.sender_name,
        text: (cleanText || r.content).slice(0, 180),
        tag,
        urls,
        messageId: r.id,
        createdAt: r.created_at,
      });
    }
  }

  // Extract Notes & Pinned Highlights
  const notes: Array<{ sender: string; text: string; messageId?: string; createdAt?: string }> = [];
  if (Array.isArray(pinnedItems)) {
    for (const p of pinnedItems) {
      if (p.text.trim()) {
        notes.push({ sender: `Pinned • ${p.sender}`, text: p.text.trim().slice(0, 220), messageId: p.id, createdAt: p.createdAt });
      }
    }
  } else if (Array.isArray(pinnedTexts)) {
    for (const p of pinnedTexts) {
      if (p.trim()) notes.push({ sender: 'Pinned', text: p.trim().slice(0, 220) });
    }
  }
  const noteRegex = /\b(note|important|decision|finalized|approved|fyi|update|deadline|milestone)\b/i;
  for (const r of ordered) {
    if (noteRegex.test(r.content) && notes.length < 12) {
      notes.push({
        sender: r.sender_name,
        text: stripCodeFences(r.content).slice(0, 220),
        messageId: r.id,
        createdAt: r.created_at,
      });
    }
  }

  const summary =
    ordered.length > 0
      ? `Discussion between ${participants.join(', ')} (${ordered.length} messages analyzed).\n\nKey highlights:\n${keyPoints.join('\n')}`
      : `${docs.length} shared file(s) in this conversation.`;

  res.json({
    summary,
    actionItems,
    links: links.slice(-25).reverse(),
    ticketsAndFeedback: ticketsAndFeedback.slice(-15).reverse(),
    notes: notes.slice(0, 12),
    docs: docs.slice(0, 20),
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

router.get('/search', async (req: AuthenticatedRequest, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  if (!q) {
    res.json({ results: [] });
    return;
  }
  const tokens = q.split(/\s+/).filter((t) => t.length > 1);
  const rows = await db.all<Record<string, unknown>>(
    `SELECT m.id, m.content, m.conversation_id, m.channel_id, m.created_at, u.name as sender_name, u.avatar_color
     FROM messages m
     JOIN users u ON u.id = m.sender_id
     WHERE m.is_deleted = 0
     ORDER BY m.created_at DESC LIMIT 200`
  );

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
