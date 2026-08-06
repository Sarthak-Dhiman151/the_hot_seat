import express from 'express';
import http from 'http';
import { Server, Socket } from 'socket.io';
import path from 'path';
import { createServer as createViteServer } from 'vite';

// Queue Operations (Abstracted for future Redis integration)
interface Question {
  id: string;
  socketId: string;
  text: string;
  timestamp: number;
}

let questionQueue: Question[] = [];

const queue = {
  push: async (question: Question) => {
    questionQueue.push(question);
  },
  unshift: async (question: Question) => {
    questionQueue.unshift(question);
  },
  popOldest: async (requesterSocketId?: string): Promise<Question | null> => {
    if (questionQueue.length === 0) return null;
    
    if (!requesterSocketId) {
      return questionQueue.shift() || null;
    }

    // Find the oldest question not asked by the requester
    const index = questionQueue.findIndex(q => q.socketId !== requesterSocketId);
    if (index !== -1) {
      // Remove and return that question
      return questionQueue.splice(index, 1)[0];
    }
    
    return null;
  },
  getLength: async (): Promise<number> => {
    return questionQueue.length;
  },
  removeBySocketId: async (socketId: string) => {
    questionQueue = questionQueue.filter((q) => q.socketId !== socketId);
  }
};

async function startServer() {
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server, {
    cors: {
      origin: '*',
    },
  });

  let onlineCount = 0;
  const userRoles: Record<string, string> = {};

  const broadcastCounts = () => {
    let interviewers = 0;
    let roleplayers = 0;
    for (const id in userRoles) {
      if (userRoles[id] === 'ask') interviewers++;
      if (userRoles[id] === 'answer') roleplayers++;
    }
    io.emit('online_count', { total: onlineCount, interviewers, roleplayers });
  };

  io.on('connection', (socket: Socket) => {
    onlineCount++;
    userRoles[socket.id] = 'home';
    broadcastCounts();
    console.log(`User connected: ${socket.id}. Total online: ${onlineCount}`);

    socket.on('set_role', (role) => {
      userRoles[socket.id] = role;
      broadcastCounts();
    });

    const isSpam = (text: string): boolean => {
      // Drop repetitive gibberish (e.g. 6+ identical characters)
      if (/(.)\1{5,}/.test(text)) return true;
      // Flagged keywords
      const flagged = ['spam_test_string', 'shadowban_me'];
      const lower = text.toLowerCase();
      if (flagged.some(word => lower.includes(word))) return true;
      return false;
    };

    // Ask a question
    socket.on('submit_question', async (data) => {
      const { text } = data;
      if (!text || text.trim() === '') return;
      
      // Heuristic spam filtering
      if (isSpam(text)) {
        console.log(`Spam detected and dropped from ${socket.id}: ${text}`);
        return; // Drop or shadowban
      }
      
      const question: Question = {
        id: Math.random().toString(36).substring(2, 9),
        socketId: socket.id,
        text: text.trim(),
        timestamp: Date.now(),
      };
      
      await queue.push(question);
      console.log(`Question added from ${socket.id}: ${question.text}`);
    });

    const SYSTEM_PROMPTS = [
      "If you had to live one day over and over, which day would it be?",
      "What is a truth you believe that most people disagree with?",
      "Are we the creators of our own destiny?",
      "What's the most beautiful thing you've seen recently?",
      "If the universe is a simulation, what's the bug?",
      "What gives your life meaning?",
      "If you could whisper one message to the entire world, what would it be?",
      "What is a memory you hope you never lose?",
      "Do you think humanity is moving in the right direction?"
    ];

    // Request a question to answer
    socket.on('request_question', async () => {
      let question = await queue.popOldest(socket.id);
      
      // Queue Starvation Prevention
      if (!question) {
        question = {
          id: `sys-${Math.random().toString(36).substring(2, 9)}`,
          socketId: 'SYSTEM',
          text: SYSTEM_PROMPTS[Math.floor(Math.random() * SYSTEM_PROMPTS.length)],
          timestamp: Date.now()
        };
      }
      
      socket.emit('receive_question', question);
    });

    // Typing indicator
    socket.on('typing', (data) => {
      const { targetSocketId, characterName } = data;
      // Emit to the specific asker
      io.to(targetSocketId).emit('answerer_typing', { characterName });
    });

    // Submit answer
    socket.on('submit_answer', (data) => {
      const { targetSocketId, questionId, answer, characterName } = data;
      // Send the answer directly to the asker
      io.to(targetSocketId).emit('receive_answer', {
        questionId,
        answer,
        characterName,
        answererSocketId: socket.id
      });
      // Clear typing indicator
      io.to(targetSocketId).emit('answerer_stopped_typing');
      console.log(`Answer submitted to ${targetSocketId} by ${characterName}`);
    });

    socket.on('drop_question', async (data) => {
      const { question } = data;
      if (question) {
        await queue.unshift(question);
        io.to(question.socketId).emit('answerer_stopped_typing');
      }
    });

    // Handle votes (could be stored to DB in the future)
    socket.on('vote_question', (data) => {
      const { targetSocketId, vote } = data;
      console.log(`Question ${data.questionId} received vote: ${vote}`);
      if (targetSocketId) {
        io.to(targetSocketId).emit('notification', {
          message: `SOMEONE THOUGHT YOUR QUESTION WAS ${vote === 'like' ? 'BASED [+]' : 'CRINGE [-]'}`,
          type: vote
        });
      }
    });

    socket.on('vote_answer', (data) => {
      const { targetSocketId, vote } = data;
      console.log(`Answer for question ${data.questionId} received vote: ${vote}`);
      if (targetSocketId) {
        io.to(targetSocketId).emit('notification', {
          message: `THE ASKER THOUGHT YOUR ANSWER WAS ${vote === 'like' ? 'BASED [+]' : 'CRINGE [-]'}`,
          type: vote
        });
      }
    });

    socket.on('join_mainframe', () => {
      socket.join('mainframe_chat');
    });

    socket.on('leave_mainframe', () => {
      socket.leave('mainframe_chat');
    });

    socket.on('send_global_message', (data) => {
      const { characterName, message } = data;
      if (!characterName || !message || message.trim() === '') return;
      
      // Dispatch immediately, no history stored
      io.to('mainframe_chat').emit('receive_global_message', {
        id: Math.random().toString(36).substring(2, 9),
        characterName: characterName.trim(),
        message: message.trim(),
        timestamp: Date.now()
      });
    });

    socket.on('disconnect', async () => {
      onlineCount--;
      delete userRoles[socket.id];
      broadcastCounts();
      console.log(`User disconnected: ${socket.id}. Total online: ${onlineCount}`);
      await queue.removeBySocketId(socket.id);
    });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on port ${PORT}`);
  });
}

startServer();
