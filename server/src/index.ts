import express from 'express';
import http from 'node:http';
import cors from 'cors';
import { Server } from 'socket.io';
import { initSchema, isPostgres } from './db/database.js';
import { seedDatabase } from './db/seed.js';
import { setupSocket } from './socket/index.js';
import authRoutes from './routes/auth.js';
import usersRoutes from './routes/users.js';
import chatRoutes from './routes/chat.js';
import teamsRoutes from './routes/teams.js';
import meetingsRoutes from './routes/meetings.js';
import callsRoutes from './routes/calls.js';
import filesRoutes from './routes/files.js';
import notificationsRoutes from './routes/notifications.js';
import aiRoutes from './routes/ai.js';
import meetingAiRoutes from './routes/meetingAi.js';

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
  },
});

app.set('io', io);
setupSocket(io);

app.use(cors());
app.use(express.json({ limit: '15mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', product: 'Connectors', timestamp: new Date().toISOString() });
});

app.use('/api/auth', authRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/teams', teamsRoutes);
app.use('/api/meetings', meetingsRoutes);
app.use('/api/calls', callsRoutes);
app.use('/api/files', filesRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/meeting-ai', meetingAiRoutes);

const PORT = Number(process.env.PORT || 4000);
await initSchema();
await seedDatabase();
server.listen(PORT, () => {
  console.log(`Connectors server running on http://localhost:${PORT} (${isPostgres ? 'PostgreSQL' : 'SQLite'})`);
});
