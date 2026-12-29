import fs from 'node:fs';
import path from 'node:path';
import { db, isPostgres, uploadRoot } from './database.js';
import { hashPassword } from '../utils/auth.js';

export async function seedDatabase(): Promise<void> {
  // On production PostgreSQL (Neon), keep only real user accounts — remove demo seed accounts
  if (isPostgres) {
    await db.run("DELETE FROM users WHERE email LIKE '%@connectors.io' AND id IN ('u-alex', 'u-maya', 'u-marcus', 'u-elena', 'u-priya')");
    return;
  }

  const existing = await db.get<{ count: number | string }>('SELECT COUNT(*) as count FROM users');
  if (Number(existing?.count || 0) > 0) return;

  const prep = (sql: string) => ({
    run: (...params: unknown[]) => db.run(sql, ...params),
  });

  const now = new Date();
  const iso = (offsetMin = 0) => new Date(now.getTime() + offsetMin * 60000).toISOString();

  const demoPassword = hashPassword('Demo1234!');

  const users = [
    {
      id: 'u-alex',
      name: 'Alex Rivera',
      email: 'alex@connectors.io',
      avatar_color: '#4F46E5',
      title: 'Product Lead',
      department: 'Product',
      status: 'online',
      custom_status: 'Shipping Connectors v1.0',
    },
    {
      id: 'u-maya',
      name: 'Maya Lin',
      email: 'maya@connectors.io',
      avatar_color: '#06B6D4',
      title: 'Staff Design Engineer',
      department: 'Design',
      status: 'online',
      custom_status: 'Reviewing design tokens',
    },
    {
      id: 'u-marcus',
      name: 'Marcus Vance',
      email: 'marcus@connectors.io',
      avatar_color: '#10B981',
      title: 'Principal Backend Architect',
      department: 'Engineering',
      status: 'busy',
      custom_status: 'In deep focus — WebRTC',
    },
    {
      id: 'u-elena',
      name: 'Elena Rostova',
      email: 'elena@connectors.io',
      avatar_color: '#8B5CF6',
      title: 'Engineering Manager',
      department: 'Engineering',
      status: 'away',
      custom_status: 'Back in 15 mins',
    },
    {
      id: 'u-priya',
      name: 'Priya Patel',
      email: 'priya@connectors.io',
      avatar_color: '#F59E0B',
      title: 'AI & Data Specialist',
      department: 'AI Labs',
      status: 'online',
      custom_status: 'Testing meeting summaries',
    },
  ];

  const insertUser = prep(`
    INSERT INTO users (id, name, email, password_hash, avatar_color, title, department, status, custom_status, theme, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'light', ?)
  `);

  for (const u of users) {
    await insertUser.run(
      u.id,
      u.name,
      u.email,
      demoPassword,
      u.avatar_color,
      u.title,
      u.department,
      u.status,
      u.custom_status,
      iso(-10080)
    );
  }

  // Contacts for Alex
  const insertContact = prep(`
    INSERT INTO contacts (id, user_id, contact_id, group_name, status, requester_id, created_at)
    VALUES (?, ?, ?, ?, 'accepted', ?, ?)
  `);
  const pairs: Array<[string, string, string]> = [
    ['u-alex', 'u-maya', 'Favorites'],
    ['u-maya', 'u-alex', 'Favorites'],
    ['u-alex', 'u-marcus', 'Engineering'],
    ['u-marcus', 'u-alex', 'Product'],
    ['u-alex', 'u-elena', 'Engineering'],
    ['u-elena', 'u-alex', 'Product'],
    ['u-alex', 'u-priya', 'AI Labs'],
    ['u-priya', 'u-alex', 'Product'],
  ];
  for (let idx = 0; idx < pairs.length; idx++) {
    const [u1, u2, grp] = pairs[idx];
    await insertContact.run(`c-${idx + 1}`, u1, u2, grp, u1, iso(-5000));
  }

  // Conversations
  const insertConv = prep(`
    INSERT INTO conversations (id, type, name, avatar_color, created_by, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const insertConvMember = prep(`
    INSERT INTO conversation_members (conversation_id, user_id, role, unread_count, last_read_at)
    VALUES (?, ?, ?, ?, ?)
  `);

  await insertConv.run('conv-maya', 'dm', '', '#06B6D4', 'u-alex', iso(-1440), iso(-12));
  await insertConvMember.run('conv-maya', 'u-alex', 'member', 0, iso(-12));
  await insertConvMember.run('conv-maya', 'u-maya', 'member', 0, iso(-15));

  await insertConv.run('conv-marcus', 'dm', '', '#10B981', 'u-alex', iso(-2880), iso(-45));
  await insertConvMember.run('conv-marcus', 'u-alex', 'member', 1, iso(-60));
  await insertConvMember.run('conv-marcus', 'u-marcus', 'member', 0, iso(-45));

  await insertConv.run('conv-launch', 'group', 'Connectors Launch Crew', '#4F46E5', 'u-alex', iso(-4320), iso(-5));
  await insertConvMember.run('conv-launch', 'u-alex', 'admin', 0, iso(-5));
  await insertConvMember.run('conv-launch', 'u-maya', 'member', 0, iso(-10));
  await insertConvMember.run('conv-launch', 'u-marcus', 'member', 1, iso(-30));
  await insertConvMember.run('conv-launch', 'u-priya', 'member', 0, iso(-10));

  // Messages
  const insertMsg = prep(`
    INSERT INTO messages (id, conversation_id, channel_id, thread_parent_id, sender_id, content, type, attachments, reply_to_id, reactions, is_pinned, read_by, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  await insertMsg.run(
    'm-1',
    'conv-maya',
    null,
    null,
    'u-maya',
    'Hey Alex! I just finalized the Connectors logo and the light/dark theme tokens. Ready for a quick review?',
    'text',
    '[]',
    null,
    JSON.stringify({ '🔥': ['u-alex'], '👍': ['u-alex'] }),
    0,
    JSON.stringify(['u-alex', 'u-maya']),
    iso(-40),
    iso(-40)
  );
  await insertMsg.run(
    'm-2',
    'conv-maya',
    null,
    null,
    'u-alex',
    'Looks super crisp! The indigo-to-teal gradient feels distinct from Teams and Slack.',
    'text',
    '[]',
    'm-1',
    JSON.stringify({ '❤️': ['u-maya'] }),
    1,
    JSON.stringify(['u-alex', 'u-maya']),
    iso(-25),
    iso(-25)
  );
  await insertMsg.run(
    'm-3',
    'conv-maya',
    null,
    null,
    'u-maya',
    'Awesome! Let us hop on a quick video call after standup to walk through the WebRTC meeting room UI.',
    'text',
    '[]',
    null,
    '{}',
    0,
    JSON.stringify(['u-alex', 'u-maya']),
    iso(-12),
    iso(-12)
  );

  await insertMsg.run(
    'm-4',
    'conv-marcus',
    null,
    null,
    'u-marcus',
    'WebRTC peer signaling and ICE candidate relay over Socket.IO are live. Screen share + gallery view tested cleanly.',
    'text',
    '[]',
    null,
    JSON.stringify({ '🚀': ['u-alex'] }),
    0,
    JSON.stringify(['u-marcus']),
    iso(-45),
    iso(-45)
  );

  await insertMsg.run(
    'm-5',
    'conv-launch',
    null,
    null,
    'u-priya',
    'AI meeting notes & action item extraction are wired up. Try clicking the AI Sparkle icon in any chat or meeting!',
    'text',
    '[]',
    null,
    JSON.stringify({ '✨': ['u-alex', 'u-maya'] }),
    1,
    JSON.stringify(['u-alex', 'u-priya']),
    iso(-20),
    iso(-20)
  );
  await insertMsg.run(
    'm-6',
    'conv-launch',
    null,
    null,
    'u-alex',
    'Great work team! Remember we have our Weekly Architecture Sync today. Please upload any final specs to Files.',
    'text',
    '[]',
    null,
    '{}',
    0,
    JSON.stringify(['u-alex']),
    iso(-5),
    iso(-5)
  );

  // Teams & Channels
  const insertTeam = prep(`
    INSERT INTO teams (id, name, description, avatar_color, is_public, created_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const insertTeamMember = prep(`
    INSERT INTO team_members (team_id, user_id, role, joined_at)
    VALUES (?, ?, ?, ?)
  `);
  const insertChannel = prep(`
    INSERT INTO channels (id, team_id, name, description, type, created_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  await insertTeam.run('t-product', 'Product & Design', 'Product strategy, UX design, and launch coordination', '#4F46E5', 1, 'u-alex', iso(-10000));
  const prodMembers = ['u-alex', 'u-maya', 'u-priya', 'u-elena'];
  for (let i = 0; i < prodMembers.length; i++) {
    await insertTeamMember.run('t-product', prodMembers[i], i === 0 ? 'owner' : 'member', iso(-9000));
  }

  await insertTeam.run('t-eng', 'Engineering Core', 'Real-time architecture, WebRTC, and infrastructure', '#10B981', 1, 'u-marcus', iso(-10000));
  const engMembers = ['u-marcus', 'u-alex', 'u-elena', 'u-priya'];
  for (let i = 0; i < engMembers.length; i++) {
    await insertTeamMember.run('t-eng', engMembers[i], i === 0 ? 'owner' : i === 1 ? 'admin' : 'member', iso(-9000));
  }

  await insertChannel.run('ch-general', 't-product', 'general', 'Team-wide announcements and updates', 'public', 'u-alex', iso(-9500));
  await insertChannel.run('ch-design', 't-product', 'design-system', 'Typography, tokens, and component reviews', 'public', 'u-maya', iso(-8000));
  await insertChannel.run('ch-exec', 't-product', 'launch-war-room', 'Private launch readiness & release checklist', 'private', 'u-alex', iso(-7000));

  await insertChannel.run('ch-eng-gen', 't-eng', 'general', 'Engineering announcements and RFCs', 'public', 'u-marcus', iso(-9500));
  await insertChannel.run('ch-webrtc', 't-eng', 'webrtc-media', 'Audio, video, screen share, and TURN/STUN discussion', 'public', 'u-marcus', iso(-6000));

  // Channel messages + thread
  await insertMsg.run(
    'm-ch-1',
    null,
    'ch-general',
    null,
    'u-alex',
    'Welcome to Connectors! This channel is for all Product & Design announcements. Use threads to keep discussions tidy.',
    'announcement',
    '[]',
    null,
    JSON.stringify({ '🎉': ['u-maya', 'u-priya'] }),
    1,
    JSON.stringify(['u-alex', 'u-maya']),
    iso(-600),
    iso(-600)
  );
  await insertMsg.run(
    'm-ch-2',
    null,
    'ch-general',
    'm-ch-1',
    'u-maya',
    'Excited to collaborate here! Let us pin the brand guidelines doc too.',
    'text',
    '[]',
    null,
    '{}',
    0,
    JSON.stringify(['u-maya', 'u-alex']),
    iso(-540),
    iso(-540)
  );
  await insertMsg.run(
    'm-ch-3',
    null,
    'ch-design',
    null,
    'u-maya',
    'Updated the dark mode contrast ratios across all cards and modals. Check out the preview!',
    'text',
    '[]',
    null,
    JSON.stringify({ '👀': ['u-alex'] }),
    0,
    JSON.stringify(['u-maya']),
    iso(-180),
    iso(-180)
  );

  // Meetings
  const insertMeeting = prep(`
    INSERT INTO meetings (id, title, description, host_id, meeting_code, start_time, end_time, recurrence, status, participants, notes, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  await insertMeeting.run(
    'mtg-1',
    'Daily Product & Design Standup',
    'Quick 15-minute sync on UI polish and WebRTC testing',
    'u-alex',
    'conn-standup-01',
    iso(60),
    iso(90),
    'daily',
    'scheduled',
    JSON.stringify([
      { userId: 'u-alex', rsvp: 'accepted' },
      { userId: 'u-maya', rsvp: 'accepted' },
      { userId: 'u-priya', rsvp: 'accepted' },
    ]),
    '',
    iso(-1440)
  );
  await insertMeeting.run(
    'mtg-2',
    'WebRTC Architecture & Scaling Review',
    'Review SFU/mesh topology, screen share bitrate, and call recording',
    'u-marcus',
    'conn-webrtc-02',
    iso(1440),
    iso(1500),
    'weekly',
    'scheduled',
    JSON.stringify([
      { userId: 'u-marcus', rsvp: 'accepted' },
      { userId: 'u-alex', rsvp: 'accepted' },
      { userId: 'u-elena', rsvp: 'pending' },
    ]),
    '',
    iso(-2880)
  );
  await insertMeeting.run(
    'mtg-3',
    'Connectors Brand Kickoff',
    'Initial design system & branding alignment',
    'u-maya',
    'conn-brand-03',
    iso(-1440),
    iso(-1380),
    'none',
    'ended',
    JSON.stringify([
      { userId: 'u-maya', rsvp: 'accepted' },
      { userId: 'u-alex', rsvp: 'accepted' },
    ]),
    'Summary: Agreed on Indigo (#4F46E5) and Teal (#06B6D4) palette, Inter typography, and 3-pane desktop layout.',
    iso(-2880)
  );

  // Calls history
  const insertCall = prep(`
    INSERT INTO calls (id, caller_id, participants, type, is_group, status, started_at, ended_at, duration_seconds)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  await insertCall.run('call-1', 'u-maya', JSON.stringify(['u-maya', 'u-alex']), 'video', 0, 'ended', iso(-300), iso(-282), 1080);
  await insertCall.run('call-2', 'u-marcus', JSON.stringify(['u-marcus', 'u-alex']), 'audio', 0, 'missed', iso(-120), iso(-120), 0);
  await insertCall.run('call-3', 'u-alex', JSON.stringify(['u-alex', 'u-maya', 'u-priya']), 'video', 1, 'ended', iso(-1500), iso(-1465), 2100);

  // Sample Files
  const sampleReadme = path.join(uploadRoot, 'sample-brand-guide.txt');
  fs.writeFileSync(
    sampleReadme,
    `CONNECTORS BRAND & ARCHITECTURE GUIDE\n===================================\n\nPrimary Brand Colors:\n- Indigo Core: #4F46E5\n- Teal Pulse: #06B6D4\n- Slate Ink: #0F172A\n\nTypography: Plus Jakarta Sans (Headings), Inter (UI & Body)\n`
  );
  await db.run(
    `INSERT INTO files (id, name, original_name, mime_type, size, path, uploaded_by, conversation_id, channel_id, permissions, shared_with, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    'f-1',
    'Connectors_Brand_Guide.txt',
    'Connectors_Brand_Guide.txt',
    'text/plain',
    fs.statSync(sampleReadme).size,
    sampleReadme,
    'u-maya',
    null,
    'ch-design',
    'public',
    '[]',
    iso(-400)
  );

  // Notifications for Alex
  const insertNotif = prep(`
    INSERT INTO notifications (id, user_id, type, title, body, link, is_read, metadata, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  await insertNotif.run('n-1', 'u-alex', 'missed_call', 'Missed audio call', 'Marcus Vance tried to reach you', '/calls', 0, JSON.stringify({ fromUserId: 'u-marcus' }), iso(-120));
  await insertNotif.run('n-2', 'u-alex', 'mention', 'Priya Patel mentioned @everyone', 'In Connectors Launch Crew: AI meeting notes & action item extraction...', '/chat/conv-launch', 0, JSON.stringify({ conversationId: 'conv-launch' }), iso(-20));
  await insertNotif.run('n-3', 'u-alex', 'meeting', 'Upcoming meeting in 1 hour', 'Daily Product & Design Standup starts soon', '/meetings', 0, JSON.stringify({ meetingId: 'mtg-1' }), iso(-5));
  await insertNotif.run('n-4', 'u-alex', 'file', 'New file shared', 'Maya Lin shared Connectors_Brand_Guide.txt in #design-system', '/files', 1, JSON.stringify({ fileId: 'f-1' }), iso(-400));
}
