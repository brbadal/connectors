const TYPO_MAP: Record<string, string> = {
  teh: 'the',
  adn: 'and',
  nad: 'and',
  nott: 'not',
  collecter: 'collector',
  recieve: 'receive',
  seperate: 'separate',
  definately: 'definitely',
  definitly: 'definitely',
  occured: 'occurred',
  untill: 'until',
  tommorow: 'tomorrow',
  tomorow: 'tomorrow',
  moring: 'morning',
  mornign: 'morning',
  mesage: 'message',
  messege: 'message',
  meetng: 'meeting',
  meting: 'meeting',
  wierd: 'weird',
  becuase: 'because',
  beacuse: 'because',
  thier: 'their',
  wich: 'which',
  whch: 'which',
  wiht: 'with',
  jsut: 'just',
  helo: 'hello',
  helllo: 'hello',
  heloo: 'hello',
  thnaks: 'thanks',
  tahnks: 'thanks',
  dont: "don't",
  cant: "can't",
  wont: "won't",
  didnt: "didn't",
  doesnt: "doesn't",
  isnt: "isn't",
  wasnt: "wasn't",
  arent: "aren't",
  youre: "you're",
  theyre: "they're",
  thats: "that's",
  whats: "what's",
  im: "I'm",
  ive: "I've",
  ill: "I'll",
  alot: 'a lot',
  realy: 'really',
  relly: 'really',
  probaly: 'probably',
  probly: 'probably',
  langauge: 'language',
  enviroment: 'environment',
  goverment: 'government',
  accomodate: 'accommodate',
  acheive: 'achieve',
  adress: 'address',
  calender: 'calendar',
  comming: 'coming',
  congradulations: 'congratulations',
  foriegn: 'foreign',
  freind: 'friend',
  frend: 'friend',
  frendly: 'friendly',
  freindly: 'friendly',
  gud: 'good',
  happend: 'happened',
  immediatly: 'immediately',
  independant: 'independent',
  knowlege: 'knowledge',
  neccessary: 'necessary',
  noticable: 'noticeable',
  ocassion: 'occasion',
  persue: 'pursue',
  posible: 'possible',
  prefered: 'preferred',
  publically: 'publicly',
  refered: 'referred',
  relevent: 'relevant',
  rememeber: 'remember',
  similer: 'similar',
  succesful: 'successful',
  suprise: 'surprise',
  writting: 'writing',
  spellling: 'spelling',
  correcttion: 'correction',
  forword: 'forward',
  cancle: 'cancel',
  accpet: 'accept',
  rejct: 'reject',
  serch: 'search',
  seach: 'search',
  pepole: 'people',
  poeple: 'people',
  projct: 'project',
  upate: 'update',
  delte: 'delete',
  emial: 'email',
  eamil: 'email',
  pasword: 'password',
  passwrd: 'password',
  acount: 'account',
  visueal: 'visual',
  vissible: 'visible',
  thsi: 'this',
  taht: 'that',
  yuo: 'you',
  wsa: 'was',
  hve: 'have',
  wll: 'will',
  wuld: 'would',
  shuld: 'should',
  culd: 'could',
  cna: 'can',
  frm: 'from',
  graet: 'great',
  bettr: 'better',
  simpel: 'simple',
};

const COMMON_WORDS = new Set([
  'the', 'be', 'to', 'of', 'and', 'a', 'in', 'that', 'have', 'i', 'it', 'for', 'not', 'on', 'with',
  'he', 'as', 'you', 'do', 'at', 'this', 'but', 'his', 'by', 'from', 'they', 'we', 'say', 'her',
  'she', 'or', 'an', 'will', 'my', 'one', 'all', 'would', 'there', 'their', 'what', 'so', 'up',
  'out', 'if', 'about', 'who', 'get', 'which', 'go', 'me', 'when', 'make', 'can', 'like', 'time',
  'no', 'just', 'him', 'know', 'take', 'people', 'into', 'year', 'your', 'good', 'some', 'could',
  'them', 'see', 'other', 'than', 'then', 'now', 'look', 'only', 'come', 'its', 'over', 'think',
  'also', 'back', 'after', 'use', 'two', 'how', 'our', 'work', 'first', 'well', 'way', 'even',
  'new', 'want', 'because', 'any', 'these', 'give', 'day', 'most', 'us', 'need', 'call', 'chat',
  'team', 'teams', 'meeting', 'video', 'audio', 'file', 'files', 'send', 'edit', 'delete', 'save',
  'close', 'open', 'search', 'find', 'show', 'hide', 'user', 'users', 'group', 'channel', 'message',
  'messages', 'reply', 'forward', 'copy', 'pin', 'mute', 'block', 'accept', 'reject', 'decline',
  'cancel', 'login', 'logout', 'email', 'password', 'account', 'profile', 'settings', 'status',
  'online', 'away', 'busy', 'offline', 'today', 'tomorrow', 'yesterday', 'morning', 'evening',
  'night', 'please', 'thanks', 'thank', 'sorry', 'hello', 'hi', 'hey', 'okay', 'yes', 'great',
  'nice', 'better', 'best', 'simple', 'easy', 'visual', 'light', 'dark', 'color', 'colors',
  'design', 'screen', 'share', 'record', 'recording', 'calendar', 'schedule', 'invite', 'link',
  'company', 'project', 'projects', 'client', 'server', 'database', 'error', 'issue', 'update',
  'check', 'test', 'testing', 'working', 'works', 'worked', 'spelling', 'correction', 'collector',
  'connect', 'connectors', 'friend', 'friendly', 'person', 'personal', 'privacy', 'security',
  'encrypted', 'encryption', 'notification', 'notifications', 'popup', 'hover', 'click', 'button',
]);

function editDistance1(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  if (a === b) return true;
  let diffs = 0;
  if (a.length === b.length) {
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) {
        if (i + 1 < a.length && a[i] === b[i + 1] && a[i + 1] === b[i]) {
          i++;
          diffs++;
        } else {
          diffs++;
        }
        if (diffs > 1) return false;
      }
    }
    return diffs === 1;
  }
  const [shorter, longer] = a.length < b.length ? [a, b] : [b, a];
  let i = 0;
  let j = 0;
  while (i < shorter.length && j < longer.length) {
    if (shorter[i] !== longer[j]) {
      if (i !== j) return false;
      j++;
    } else {
      i++;
      j++;
    }
  }
  return true;
}

const CUSTOM_DICT_KEY = 'connectors_custom_dict';

export function getCustomDictionary(): string[] {
  try {
    return JSON.parse(localStorage.getItem(CUSTOM_DICT_KEY) || '[]');
  } catch {
    return [];
  }
}

export function addToCustomDictionary(word: string): void {
  const lower = word.toLowerCase();
  const cur = getCustomDictionary();
  if (!cur.includes(lower)) {
    localStorage.setItem(CUSTOM_DICT_KEY, JSON.stringify([...cur, lower]));
  }
}

export interface SpellingSuggestion {
  wrong: string;
  suggestions: string[];
  start: number;
  end: number;
}

/**
 * Finds misspelled completed words and returns up to 3 top candidate replacements each.
 */
export function findSpellingSuggestions(text: string, ignoredWords: string[] = []): SpellingSuggestion[] {
  const results: SpellingSuggestion[] = [];
  const customDict = new Set([...getCustomDictionary(), ...ignoredWords.map((w) => w.toLowerCase())]);
  const regex = /\b([a-zA-Z]{2,})\b/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    const word = match[1];
    const start = match.index;
    const end = start + word.length;

    const prevChar = start > 0 ? text[start - 1] : '';
    const nextChar = end < text.length ? text[end] : '';
    if (prevChar === '@' || (nextChar && !/[\s.,!?;:]/.test(nextChar))) continue;
    if (!nextChar) continue;

    const lower = word.toLowerCase();
    if (COMMON_WORDS.has(lower) || customDict.has(lower)) continue;

    const candidates: string[] = [];
    if (TYPO_MAP[lower]) candidates.push(TYPO_MAP[lower]);

    if (lower.length >= 3) {
      for (const candidate of COMMON_WORDS) {
        if (candidate.length >= 3 && editDistance1(lower, candidate) && !candidates.includes(candidate)) {
          candidates.push(candidate);
          if (candidates.length >= 3) break;
        }
      }
    }

    if (candidates.length > 0) {
      const isCap = word[0] === word[0].toUpperCase() && word[0] !== word[0].toLowerCase();
      const formatted = candidates.map((c) => (isCap ? c.charAt(0).toUpperCase() + c.slice(1) : c));
      results.push({ wrong: word, suggestions: formatted, start, end });
    }
  }

  return results;
}
