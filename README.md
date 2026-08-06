# The Hot Seat

The Hot Seat is an interactive, real-time question-and-answer and roleplay application. It allows users to join as interviewers or roleplayers, asking questions and providing answers in a live queue format.

## Features

- **Real-time Interactions**: Powered by Socket.IO for live messaging, role assignments, and online user counts.
- **Role Selection**: Users can choose to be "interviewers" (asking questions) or "roleplayers" (answering questions).
- **Question Queue System**: Questions are queued up on the server and efficiently popped to active roleplayers, preventing starvation.
- **Spam Filtering**: Heuristic-based spam prevention drops repetitive gibberish or flagged keywords before they reach the queue.
- **Voting Mechanism**: Users can provide feedback on questions and answers, sending real-time notifications based on votes.
- **Typing Indicators**: Real-time feedback when a roleplayer is typing out an answer to your question.
- **Global Mainframe Chat**: A separate broadcast channel for global server announcements and messages.

## Technology Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS, Lucide React, Framer Motion
- **Backend**: Express (Node.js), Socket.IO
- **Build Tools**: Vite, esbuild (for server bundling)

## Setup and Installation

### Prerequisites
- Node.js (v18 or higher recommended)
- npm or yarn

### Installation

1. Clone the repository:
   ```bash
   git clone <repository_url>
   cd the_hot_seat
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Environment Variables (optional):
   Copy `.env.example` to `.env` if you need to set up Google AI Studio keys or app URLs for further extensions.
   ```bash
   cp .env.example .env
   ```

## Development

To run the application in development mode with hot-reloading:

```bash
npm run dev
```

The application uses `vite` middleware to serve the frontend and a custom `server.ts` Express/Socket.IO backend concurrently.

## Production

To build the application for production deployment:

1. Build both frontend and backend:
   ```bash
   npm run build
   ```
   This will bundle the frontend using Vite into the `dist/` directory, and the backend using esbuild into `dist/server.cjs`.

2. Start the production server:
   ```bash
   npm run start
   ```
   The backend will now efficiently serve the pre-built `dist/` static files.

## Contributing

Pull requests are welcome. For major changes, please open an issue first to discuss what you would like to change.

## License

MIT
