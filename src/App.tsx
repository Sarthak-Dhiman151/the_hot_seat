/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { toPng } from 'html-to-image';
import { playAlert, playBlip, playClick, playError, playSuccess, startAmbientNoise, setMuted, isMuted } from './audio';

const ASCII_SKULL = `
      _.--""--._
     /  _    _  \\
    |  (o)  (o)  |
    |      _     |
    \\     '-'    /
     '--.____.--'
`;

const ASCII_FLOPPY = `
   ________
  |      | |
  |  []  | |
  |______| |
  '--------'
`;

const BackgroundStars = () => {
  const [stars, setStars] = useState<{id: number, top: string, left: string, size: number, opacity: number}[]>([]);
  useEffect(() => {
    const newStars = Array.from({ length: 50 }).map((_, i) => ({
      id: i,
      top: Math.random() * 100 + '%',
      left: Math.random() * 100 + '%',
      size: Math.random() * 2 + 1,
      opacity: Math.random() * 0.5 + 0.1,
    }));
    setStars(newStars);
  }, []);

  return (
    <div className="fixed inset-0 overflow-hidden pointer-events-none z-0">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_70%_50%,_rgba(255,176,0,0.15),_transparent_60%)]" />
      {stars.map(s => (
        <div key={s.id} className="absolute bg-white" style={{ top: s.top, left: s.left, width: s.size, height: s.size, opacity: s.opacity }} />
      ))}
    </div>
  );
};

const EARTH_MAP = [
  "00000000000000000000000000000000",
  "00000111000000000011111111100000",
  "00001111100000001111111111110000",
  "00011111110000001111111111111000",
  "00111111110000011111111111111100",
  "00111111111000111111111111111100",
  "00011111111001111111111111111100",
  "00001111111101111111110011111100",
  "00000111111101111111100011111100",
  "00000011111000111111000011111000",
  "00000011110000011110000001110000",
  "00000001100000011100000000100000",
  "00000001000000011000000000000000",
  "00000000000000000000000000000000",
  "00000000000001111111000000000000",
  "00000000000000000000000000000000",
];

function renderMap(offsetX: number, fill: string, keyPrefix: string) {
  const rects: React.ReactNode[] = [];
  for (let y = 0; y < EARTH_MAP.length; y++) {
    const row = EARTH_MAP[y];
    let x = 0;
    while (x < row.length) {
      if (row[x] === "1") {
        let run = 1;
        while (x + run < row.length && row[x + run] === "1") run++;
        rects.push(
          <rect
            key={`${keyPrefix}-${x}-${y}`}
            x={offsetX + x}
            y={y}
            width={run}
            height={1}
            fill={fill}
          />
        );
        x += run;
      } else {
        x++;
      }
    }
  }
  return rects;
}

const PixelEarth = () => {
  const stageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const el = stageRef.current;
      if (!el) return;
      const x = (e.clientX / window.innerWidth - 0.5) * 2;
      const y = (e.clientY / window.innerHeight - 0.5) * 2;
      el.style.setProperty("--mx", x.toFixed(3));
      el.style.setProperty("--my", y.toFixed(3));
    };
    window.addEventListener("pointermove", onMove);
    return () => window.removeEventListener("pointermove", onMove);
  }, []);

  return (
    <div 
      ref={stageRef}
      className="w-[400px] h-[400px] rounded-full flex items-center justify-center relative overflow-hidden shadow-[0_0_100px_rgba(255,176,0,0.15)] group transition-transform"
      style={{
        background: 'linear-gradient(to bottom, #2a2210 0%, #000000 100%)',
        boxShadow: 'inset 0 -20px 60px rgba(0,0,0,0.8), 0 0 100px rgba(255,176,0,0.15), inset 0 0 0 1px rgba(255,176,0,0.3)'
      }}
    >
      <style>{`
        @keyframes earthSpin {
          0% { transform: translateX(0); }
          100% { transform: translateX(-50%); }
        }
        .earth-spin {
          animation: earthSpin 40s linear infinite;
        }
      `}</style>
      <svg 
        viewBox="0 0 32 16" 
        className="absolute top-0 left-0 w-[200%] h-[100%] opacity-90 transition-transform duration-200 ease-out"
        style={{
          transform: 'translate(calc(var(--mx, 0) * -15px), calc(var(--my, 0) * -10px))'
        }}
        preserveAspectRatio="none"
      >
        <g className="earth-spin">
           {renderMap(0, "#ffb000", "map1")}
           {renderMap(32, "#ffb000", "map2")}
        </g>
      </svg>
      {/* Dark shadow overlay on the right side of the globe for 3D effect */}
      <div className="absolute inset-0 bg-gradient-to-tr from-black/80 via-transparent to-black/20 rounded-full pointer-events-none mix-blend-multiply" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_30%,_rgba(255,176,0,0.2),_transparent_60%)] rounded-full pointer-events-none mix-blend-screen" />
    </div>
  )
}

export default function App() {
  const [view, setView] = useState<'home' | 'game'>('home');
  const [tokens, setTokens] = useState(1);
  const [activeTab, setActiveTab] = useState<'ask' | 'answer' | 'mainframe'>('ask');
  
  // Ask State
  const [questionText, setQuestionText] = useState('');
  const [askedQuestionText, setAskedQuestionText] = useState('');
  const [askStatus, setAskStatus] = useState<'idle' | 'waiting' | 'answered'>('idle');
  const [receivedAnswer, setReceivedAnswer] = useState<{ questionId: string; answer: string; characterName: string; answererSocketId: string } | null>(null);
  const [answererTyping, setAnswererTyping] = useState<string | null>(null);
  const [votedAnswer, setVotedAnswer] = useState<'like' | 'dislike' | null>(null);
  
  // Answer State
  const [characterName, setCharacterName] = useState('');
  const [fetchedQuestion, setFetchedQuestion] = useState<{ id: string; socketId: string; text: string } | null>(null);
  const [answerText, setAnswerText] = useState('');
  const [timer, setTimer] = useState(30);
  const [answerStatus, setAnswerStatus] = useState<'idle' | 'answering' | 'failed' | 'success' | 'empty'>('idle');
  const [votedQuestion, setVotedQuestion] = useState<'like' | 'dislike' | null>(null);

  // Mainframe State
  const [globalChatMessages, setGlobalChatMessages] = useState<{ id: string; characterName: string; message: string; timestamp: number }[]>([]);
  const [globalChatName, setGlobalChatName] = useState('');
  const [globalChatInput, setGlobalChatInput] = useState('');

  // Global State
  const [onlineCount, setOnlineCount] = useState({ total: 0, interviewers: 0, roleplayers: 0 });
  const [notifications, setNotifications] = useState<{ id: string; message: string; type: string }[]>([]);
  const [muted, setMutedState] = useState(isMuted);

  const toggleMute = () => {
    const newMuted = !muted;
    setMutedState(newMuted);
    setMuted(newMuted);
  };
  
  const socketRef = useRef<Socket | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const shareRef = useRef<HTMLDivElement>(null);
  const chatContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    socketRef.current = io();

    // Re-emit role on reconnect
    socketRef.current.on('connect', () => {
       const role = view === 'home' ? 'home' : activeTab;
       socketRef.current?.emit('set_role', role);
    });

    socketRef.current.on('receive_question', (question) => {
      playAlert();
      setFetchedQuestion(question);
      setAnswerStatus('answering');
      setTimer(30);
      
      // Save state to recover session on refresh
      localStorage.setItem('hotSeatState', JSON.stringify({
        question,
        endTime: Date.now() + 30000,
        characterName
      }));
      
      // Build immediate anticipation
      if (characterName.trim()) {
        socketRef.current?.emit('typing', { 
          targetSocketId: question.socketId,
          characterName 
        });
      }
    });

    socketRef.current.on('queue_empty', () => {
      playError();
      setAnswerStatus('empty');
      setTimeout(() => setAnswerStatus('idle'), 3000);
    });

    socketRef.current.on('answerer_typing', (data) => {
      setAnswererTyping(data.characterName);
    });

    socketRef.current.on('answerer_stopped_typing', () => {
      setAnswererTyping(null);
    });

    socketRef.current.on('receive_answer', (data) => {
      playAlert();
      setReceivedAnswer({ questionId: data.questionId, answer: data.answer, characterName: data.characterName, answererSocketId: data.answererSocketId });
      setAskStatus('answered');
    });

    socketRef.current.on('receive_global_message', (msg) => {
      setGlobalChatMessages(prev => {
        const updated = [...prev, msg];
        if (updated.length > 100) updated.shift();
        return updated;
      });
    });

    socketRef.current.on('online_count', (count) => {
      setOnlineCount(count);
    });

    socketRef.current.on('notification', (data) => {
      playBlip();
      const id = Math.random().toString(36).substring(2, 9);
      setNotifications(prev => [...prev, { id, ...data }]);
      setTimeout(() => {
        setNotifications(prev => prev.filter(n => n.id !== id));
      }, 5000);
    });

    return () => {
      if (socketRef.current) socketRef.current.disconnect();
    };
  }, []);

  // Timer effect for answering
  useEffect(() => {
    if (answerStatus === 'answering' && timer > 0) {
      timerRef.current = setTimeout(() => setTimer(t => t - 1), 1000);
    } else if (answerStatus === 'answering' && timer === 0) {
      playError();
      setAnswerStatus('failed');
      setFetchedQuestion(null);
      setAnswerText('');
      localStorage.removeItem('hotSeatState');
      setTimeout(() => setAnswerStatus('idle'), 3000);
    }
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [timer, answerStatus]);

  // Update role based on view/tab
  useEffect(() => {
    if (socketRef.current) {
      socketRef.current.emit('set_role', view === 'home' ? 'home' : activeTab);
      if (activeTab === 'mainframe' && view === 'game') {
        socketRef.current.emit('join_mainframe');
      } else {
        socketRef.current.emit('leave_mainframe');
      }
    }
  }, [view, activeTab]);

  useEffect(() => {
    if (chatContainerRef.current) {
      chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
    }
  }, [globalChatMessages, activeTab]);

  const handleAsk = () => {
    playClick();
    if (tokens < 1 || !questionText.trim()) return;
    setTokens(t => t - 1);
    socketRef.current?.emit('submit_question', { text: questionText });
    setAskedQuestionText(questionText);
    setAskStatus('waiting');
    setQuestionText('');
    setReceivedAnswer(null);
    setVotedAnswer(null);
  };

  const handleDropQuestion = () => {
    playClick();
    if (fetchedQuestion) {
      socketRef.current?.emit('drop_question', { question: fetchedQuestion });
    }
    localStorage.removeItem('hotSeatState');
    setFetchedQuestion(null);
    setAnswerText('');
    setAnswerStatus('idle');
    setTimer(30);
  };

  // Recover session on load
  useEffect(() => {
    const savedState = localStorage.getItem('hotSeatState');
    if (savedState) {
      try {
        const parsed = JSON.parse(savedState);
        const remaining = Math.floor((parsed.endTime - Date.now()) / 1000);
        if (remaining > 0) {
          setFetchedQuestion(parsed.question);
          setCharacterName(parsed.characterName || '');
          setAnswerStatus('answering');
          setTimer(remaining);
          setView('game');
          setActiveTab('answer');
        } else {
          localStorage.removeItem('hotSeatState');
        }
      } catch (e) {
        localStorage.removeItem('hotSeatState');
      }
    }
  }, []);

  // Global Hotkeys
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ctrl+Enter to submit
      if (e.ctrlKey && e.key === 'Enter') {
        if (view === 'game') {
          if (activeTab === 'ask' && askStatus === 'idle') {
             handleAsk();
          } else if (activeTab === 'answer' && answerStatus === 'answering') {
             handleSubmitAnswer();
          } else if (activeTab === 'mainframe') {
             handleSendGlobalMessage();
          }
        }
      }
      
      // Esc to drop question
      if (e.key === 'Escape') {
        if (view === 'game' && activeTab === 'answer' && answerStatus === 'answering') {
          handleDropQuestion();
        }
      }
      
      // Tab to switch modes
      if (e.key === 'Tab') {
        if (view === 'game' && !e.ctrlKey && !e.altKey && !e.metaKey) {
          e.preventDefault();
          playClick();
          setActiveTab(prev => {
            if (prev === 'ask') return 'answer';
            if (prev === 'answer') return 'mainframe';
            return 'ask';
          });
        }
      }
    };
    
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  const handleShare = async () => {
    if (!shareRef.current) return;
    try {
      const dataUrl = await toPng(shareRef.current, { backgroundColor: '#000000' });
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      const file = new File([blob], "hotseat-qna.png", { type: "image/png" });
      if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: 'The Hot Seat Q&A',
          files: [file]
        });
      } else {
        // Fallback download
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = 'hotseat-qna.png';
        a.click();
      }
    } catch (err) {
      console.error("Failed to share image", err);
    }
  };

  const handleSendGlobalMessage = () => {
    if (tokens < 0.5) {
      playError();
      return;
    }
    if (!globalChatName.trim() || !globalChatInput.trim()) return;

    playClick();
    setTokens(t => t - 0.5);
    socketRef.current?.emit('send_global_message', {
      characterName: globalChatName,
      message: globalChatInput
    });
    setGlobalChatInput('');
  };

  const handleFetchQuestion = () => {
    playClick();
    if (!characterName.trim()) return;
    socketRef.current?.emit('request_question');
    setVotedQuestion(null);
  };

  const handleVoteQuestion = (vote: 'like' | 'dislike') => {
    playClick();
    if (!fetchedQuestion || votedQuestion) return;
    setVotedQuestion(vote);
    socketRef.current?.emit('vote_question', { questionId: fetchedQuestion.id, vote, targetSocketId: fetchedQuestion.socketId });
  };

  const handleVoteAnswer = (vote: 'like' | 'dislike') => {
    playClick();
    if (!receivedAnswer || votedAnswer) return;
    setVotedAnswer(vote);
    socketRef.current?.emit('vote_answer', { questionId: receivedAnswer.questionId, vote, targetSocketId: receivedAnswer.answererSocketId });
  };

  const handleTypingAnswer = (text: string) => {
    setAnswerText(text);
    if (fetchedQuestion && characterName.trim()) {
      socketRef.current?.emit('typing', { 
        targetSocketId: fetchedQuestion.socketId,
        characterName 
      });
    }
  };

  const handleSubmitAnswer = () => {
    if (!answerText.trim() || !fetchedQuestion) {
      playError();
      return;
    }
    playSuccess();
    socketRef.current?.emit('submit_answer', {
      targetSocketId: fetchedQuestion.socketId,
      questionId: fetchedQuestion.id,
      answer: answerText,
      characterName
    });
    localStorage.removeItem('hotSeatState');
    setTokens(t => t + 1);
    setAnswerStatus('success');
    setFetchedQuestion(null);
    setAnswerText('');
    setTimeout(() => setAnswerStatus('idle'), 3000);
  };

  return (
    <div className="min-h-screen flex flex-col items-center p-4 sm:p-8 font-mono text-white relative z-10">
      <BackgroundStars />

      {/* Mute Button */}
      <button
        onClick={toggleMute}
        className="fixed top-4 left-4 z-50 text-gray-500 hover:text-white transition-colors p-2"
        title={muted ? "Unmute" : "Mute"}
      >
        {muted ? (
           <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="square" strokeLinejoin="miter" strokeWidth="2" d="M11 5L6 9H2v6h4l5 4V5zM22 9l-6 6M16 9l6 6"></path></svg>
        ) : (
           <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="square" strokeLinejoin="miter" strokeWidth="2" d="M11 5L6 9H2v6h4l5 4V5zM15.54 8.46a5 5 0 0 1 0 7.07M19.07 4.93a10 10 0 0 1 0 14.14"></path></svg>
        )}
      </button>

      {view === 'home' && (
        <div className="flex-1 w-full flex flex-col justify-center px-4 md:px-12 lg:px-20 relative z-10 py-12 lg:py-0">
          
          <div className="flex flex-col lg:flex-row items-center justify-between gap-12 w-full max-w-7xl mx-auto">
            <div className="flex-1 max-w-2xl text-left">
              <h1 className="text-7xl sm:text-9xl tracking-widest font-bold mb-8 leading-none flex flex-col mt-12 lg:mt-0">
                <span className="text-white chromatic-text mb-2">THE</span>
                <span className="text-white chromatic-text-alt mb-2 ml-4 lg:ml-12">HOT</span>
                <span className="text-white chromatic-text ml-2 lg:ml-8">SEAT</span>
              </h1>
              
              <div className="text-sm md:text-lg text-gray-400 tracking-[0.2em] md:tracking-[0.3em] uppercase mb-8 pb-8">
                ASK INTO THE VOID <span className="text-[#ffb000] mx-2">·</span> ANSWER FROM THE VOID
              </div>
              
              <p className="text-lg md:text-2xl text-gray-500 mb-12 leading-relaxed font-sans max-w-xl">
                Anonymous Q&A with a 30-second clock. Spend a token to ask. Roleplay as someone cooler than yourself to earn one back. Strangers will judge you either way.
              </p>
              
              <button 
                onClick={() => { startAmbientNoise(); playClick(); setView('game'); }}
                className="group border-2 border-[#ffb000] px-10 md:px-16 py-4 md:py-5 text-lg md:text-xl text-[#ffb000] hover:bg-[#ffb000] hover:text-black transition-all uppercase tracking-[0.3em] flex items-center gap-6 w-fit"
              >
                <span>ENTER</span>
                <span className="group-hover:translate-x-2 transition-transform">→</span>
              </button>
            </div>

            <div className="hidden lg:flex flex-1 justify-center items-center relative">
               <PixelEarth />
            </div>
          </div>

          <div className="mt-20 lg:mt-32 flex flex-wrap gap-x-8 gap-y-4 text-[10px] md:text-xs text-gray-500 uppercase tracking-widest border-t border-gray-900 pt-8 w-full max-w-7xl mx-auto">
            <div className="flex items-center gap-3"><span className="text-[#ffb000] text-xs">■</span> 1 TOKEN PER QUESTION</div>
            <div className="flex items-center gap-3"><span className="text-[#ffb000] text-xs">■</span> ANSWER TO EARN</div>
            <div className="flex items-center gap-3"><span className="text-[#ffb000] text-xs">■</span> 30 SECONDS ON THE CLOCK</div>
            <div className="flex items-center gap-3"><span className="text-[#ffb000] text-xs">■</span> LIKE / DISLIKE EVERYTHING</div>
            <div className="flex items-center gap-3"><span className="text-[#ffb000] text-xs">■</span> NO ACCOUNTS <span className="text-gray-700">·</span> NO MERCY</div>
          </div>
        </div>
      )}

      {view === 'game' && (
        <>
          {/* HUD */}
          <div className="w-full max-w-2xl flex justify-between items-center mb-8 border-b border-gray-800 pb-4">
            <h1 className="text-3xl tracking-widest font-bold cursor-pointer hover:text-[#ff003c] transition-colors" onClick={() => { playClick(); setView('home'); }}>THE HOT SEAT</h1>
            <div className="text-2xl">
              TOKENS: <span className={tokens > 0 ? "text-[#ff003c]" : "text-gray-500"}>{tokens}</span>
            </div>
          </div>

          {/* Tabs */}
      <div className="w-full max-w-2xl flex gap-4 mb-8">
        <button 
          onClick={() => { playClick(); setActiveTab('ask'); }}
          className={`flex-1 py-3 text-[10px] md:text-sm lg:text-xl border-2 transition-colors ${activeTab === 'ask' ? 'border-[#ff003c] text-[#ff003c]' : 'border-gray-800 text-gray-500 hover:border-gray-600'}`}
        >
          [ ASK ] (TAB)
        </button>
        <button 
          onClick={() => { playClick(); setActiveTab('answer'); }}
          className={`flex-1 py-3 text-[10px] md:text-sm lg:text-xl border-2 transition-colors ${activeTab === 'answer' ? 'border-[#ff003c] text-[#ff003c]' : 'border-gray-800 text-gray-500 hover:border-gray-600'}`}
        >
          [ ANSWER ] (TAB)
        </button>
        <button 
          onClick={() => { playClick(); setActiveTab('mainframe'); }}
          className={`flex-1 py-3 text-[10px] md:text-sm lg:text-xl border-2 transition-colors ${activeTab === 'mainframe' ? 'border-[#ff003c] text-[#ff003c]' : 'border-gray-800 text-gray-500 hover:border-gray-600'}`}
        >
          [ MAINFRAME ] (TAB)
        </button>
      </div>

      <main className="w-full max-w-2xl flex-1 flex flex-col">
        {activeTab === 'ask' && (
          <div className="flex flex-col gap-6">
            <h2 className="text-xl text-gray-400 uppercase tracking-widest mb-4">Transmit Question to the Void</h2>
            
            {askStatus === 'idle' && (
              <>
                <textarea
                  value={questionText}
                  onChange={(e) => setQuestionText(e.target.value)}
                  placeholder="WHAT KEEPS YOU AWAKE AT 3 AM?"
                  disabled={tokens < 1}
                  className="w-full bg-transparent border-b-2 border-gray-600 p-4 text-2xl resize-none h-32 focus:border-[#ff003c] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                />
                {tokens < 1 ? (
                  <p className="text-[#ff003c] text-xl mt-2 uppercase">Insufficient tokens. Answer a question.</p>
                ) : (
                  <button 
                    onClick={handleAsk}
                    disabled={!questionText.trim()}
                    className="self-end border-2 border-white px-8 py-3 text-xl hover:bg-white hover:text-black transition-all disabled:opacity-50 disabled:hover:bg-transparent disabled:hover:text-white"
                  >
                    SUBMIT [CTRL+ENTER]
                  </button>
                )}
              </>
            )}

            {askStatus === 'waiting' && (
              <div className="flex flex-col items-center justify-center py-20 gap-4 border border-dashed border-gray-700">
                <div className="text-2xl tracking-widest text-[#ffb000]">WAITING IN THE VOID...</div>
                {answererTyping && (
                  <div className="text-lg text-gray-500">{answererTyping} IS TYPING...</div>
                )}
              </div>
            )}

            {askStatus === 'answered' && receivedAnswer && (
              <div className="flex flex-col gap-6">
                <div ref={shareRef} className="flex flex-col gap-6 border-l-4 border-[#ff003c] pl-6 py-4 pr-4 bg-black/80">
                  <div className="mb-4">
                    <div className="text-sm text-gray-500 mb-2 uppercase tracking-widest">Question Asked</div>
                    <div className="text-xl text-white">"{askedQuestionText}"</div>
                  </div>
                  <div>
                    <div className="text-sm text-gray-500 mb-2 uppercase tracking-widest">Answer Received From</div>
                    <div className="text-[#ffb000] text-2xl uppercase">{receivedAnswer.characterName}</div>
                  </div>
                  <div className="text-3xl leading-relaxed whitespace-pre-wrap">
                    "{receivedAnswer.answer}"
                  </div>
                </div>

                <div className="flex items-center gap-4 mt-2">
                  <span className="text-gray-500 uppercase text-sm mr-2">RATE THIS GARBAGE:</span>
                  <button 
                    onClick={() => handleVoteAnswer('like')}
                    disabled={votedAnswer !== null}
                    className={`px-4 py-1 border transition-colors ${votedAnswer === 'like' ? 'border-[#ffb000] text-[#ffb000]' : 'border-gray-600 text-gray-400 hover:border-white hover:text-white disabled:opacity-50'}`}
                  >
                    BASED [+]
                  </button>
                  <button 
                    onClick={() => handleVoteAnswer('dislike')}
                    disabled={votedAnswer !== null}
                    className={`px-4 py-1 border transition-colors ${votedAnswer === 'dislike' ? 'border-[#ff003c] text-[#ff003c]' : 'border-gray-600 text-gray-400 hover:border-white hover:text-white disabled:opacity-50'}`}
                  >
                    CRINGE [-]
                  </button>
                </div>

                <div className="flex gap-4 mt-6">
                  <button 
                    onClick={() => { playClick(); setAskStatus('idle'); setReceivedAnswer(null); }}
                    className="border border-gray-600 text-gray-400 px-6 py-2 text-lg hover:border-white hover:text-white transition-colors uppercase"
                  >
                    Ask Another
                  </button>
                  <button 
                    onClick={() => { playClick(); handleShare(); }}
                    className="border border-[#ffb000] text-[#ffb000] px-6 py-2 text-lg hover:bg-[#ffb000] hover:text-black transition-colors uppercase flex items-center gap-2"
                  >
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path strokeLinecap="square" strokeLinejoin="miter" strokeWidth="2" d="M4 12v8h16v-8M12 4v12M8 8l4-4 4 4"></path></svg>
                    Share Image
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'answer' && (
          <div className="flex flex-col gap-6">
            <h2 className="text-xl text-gray-400 uppercase tracking-widest mb-4">Intercept Question from the Void</h2>

            {answerStatus === 'idle' && (
              <div className="flex flex-col gap-6">
                <input
                  type="text"
                  value={characterName}
                  onChange={(e) => setCharacterName(e.target.value)}
                  placeholder="WHO ARE YOU PRETENDING TO BE?"
                  className="w-full bg-transparent border-b-2 border-gray-600 p-4 text-2xl focus:border-[#ff003c] transition-colors"
                />
                <button 
                  onClick={handleFetchQuestion}
                  disabled={!characterName.trim()}
                  className="self-end border-2 border-white px-8 py-3 text-xl hover:bg-white hover:text-black transition-all disabled:opacity-50 disabled:hover:bg-transparent disabled:hover:text-white mt-4"
                >
                  FETCH QUESTION
                </button>
              </div>
            )}

            {answerStatus === 'empty' && (
              <div className="text-[#ff003c] text-2xl border border-[#ff003c] p-6 text-center tracking-widest">
                NO QUESTIONS IN THE VOID.
              </div>
            )}

            {answerStatus === 'failed' && (
              <div className="text-[#ff003c] text-4xl font-bold border-2 border-[#ff003c] p-12 text-center tracking-widest">
                FAILED. TOO SLOW.
              </div>
            )}

            {answerStatus === 'success' && (
              <div className="text-[#ffb000] text-3xl border border-[#ffb000] p-8 text-center tracking-widest">
                TRANSMISSION SUCCESSFUL. +1 TOKEN.
              </div>
            )}

            {answerStatus === 'answering' && fetchedQuestion && (
              <div className="flex flex-col gap-6">
                <div className="flex justify-between items-start border-l-4 border-gray-600 pl-4">
                  <div className="text-2xl max-w-lg">
                    "{fetchedQuestion.text}"
                    
                    <div className="flex items-center gap-3 mt-4">
                      <button 
                        onClick={() => handleVoteQuestion('like')}
                        disabled={votedQuestion !== null}
                        className={`text-sm px-3 py-1 border transition-colors ${votedQuestion === 'like' ? 'border-[#ffb000] text-[#ffb000]' : 'border-gray-600 text-gray-500 hover:border-gray-400 hover:text-gray-300 disabled:opacity-50'}`}
                      >
                        GOOD Q
                      </button>
                      <button 
                        onClick={() => handleVoteQuestion('dislike')}
                        disabled={votedQuestion !== null}
                        className={`text-sm px-3 py-1 border transition-colors ${votedQuestion === 'dislike' ? 'border-[#ff003c] text-[#ff003c]' : 'border-gray-600 text-gray-500 hover:border-gray-400 hover:text-gray-300 disabled:opacity-50'}`}
                      >
                        DUMB Q
                      </button>
                    </div>
                  </div>
                  <div className={`text-5xl font-bold ${timer <= 10 ? 'text-[#ff003c]' : 'text-white'}`}>
                    0:{timer.toString().padStart(2, '0')}
                  </div>
                </div>
                
                <textarea
                  value={answerText}
                  onChange={(e) => handleTypingAnswer(e.target.value)}
                  placeholder={`SPIT YOUR TRUTH AS ${characterName.toUpperCase()}...`}
                  className="w-full bg-transparent border border-gray-600 p-4 text-2xl resize-none h-40 focus:border-[#ff003c] transition-colors mt-4"
                  autoFocus
                />
                <div className="flex justify-between items-center mt-2">
                  <button 
                    onClick={handleDropQuestion}
                    className="border border-gray-600 text-gray-500 px-6 py-3 text-lg hover:border-gray-400 hover:text-gray-300 transition-colors uppercase"
                  >
                    DROP [ESC]
                  </button>
                  <button 
                    onClick={handleSubmitAnswer}
                    disabled={!answerText.trim()}
                    className="border-2 border-[#ff003c] text-[#ff003c] px-8 py-3 text-xl hover:bg-[#ff003c] hover:text-black transition-all disabled:opacity-50"
                  >
                    SEND TRANSMISSION [CTRL+ENTER]
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'mainframe' && (
          <div className="flex flex-col gap-6 flex-1 h-[600px]">
            <h2 className="text-xl text-gray-400 uppercase tracking-widest mb-2 border-b border-gray-800 pb-2">THE MAINFRAME [GLOBAL CHAT]</h2>
            
            <div 
              ref={chatContainerRef}
              className="flex-1 overflow-y-auto border border-gray-800 p-4 font-mono text-sm sm:text-base space-y-2 max-h-[400px] scrollbar-thin scrollbar-thumb-gray-800"
            >
              {globalChatMessages.length === 0 ? (
                <div className="text-gray-600">NO TRANSMISSIONS YET...</div>
              ) : (
                globalChatMessages.map((msg) => (
                  <div key={msg.id} className="leading-tight">
                    <span className="text-[#ff003c] mr-2">&lt;{msg.characterName}&gt;</span>
                    <span className="text-gray-300 break-words">{msg.message}</span>
                  </div>
                ))
              )}
            </div>

            <div className="flex flex-col gap-4">
              <input
                type="text"
                value={globalChatName}
                onChange={(e) => setGlobalChatName(e.target.value)}
                placeholder="[CHARACTER_NAME]"
                className="w-full bg-transparent border-b border-gray-600 p-2 text-lg focus:border-[#ff003c] transition-colors uppercase"
              />
              <textarea
                value={globalChatInput}
                onChange={(e) => setGlobalChatInput(e.target.value)}
                placeholder={tokens < 0.5 ? "INSUFFICIENT TOKENS. RETURN TO THE HOT SEAT." : "MESSAGE THE VOID (0.5 TOKENS)..."}
                disabled={tokens < 0.5 || !globalChatName.trim()}
                className="w-full bg-transparent border border-gray-600 p-3 text-lg resize-none h-20 focus:border-[#ff003c] transition-colors disabled:opacity-50"
              />
              <button 
                onClick={handleSendGlobalMessage}
                disabled={tokens < 0.5 || !globalChatName.trim() || !globalChatInput.trim()}
                className="self-end border border-white px-6 py-2 text-lg hover:bg-white hover:text-black transition-all disabled:opacity-50 disabled:hover:bg-transparent disabled:hover:text-white"
              >
                TRANSMIT [CTRL+ENTER]
              </button>
            </div>
          </div>
        )}
      </main>
      </>
      )}

      {/* Online Users */}
      <div className="fixed bottom-4 right-4 flex flex-col gap-1 text-gray-500 text-[10px] md:text-xs tracking-widest border border-gray-800 px-4 py-3 bg-black/80">
        <div>TOTAL IN VOID: <span className="text-[#ffb000]">{onlineCount.total}</span></div>
        <div className="text-gray-600">INTERVIEWERS: <span className="text-white">{onlineCount.interviewers}</span></div>
        <div className="text-gray-600">ROLEPLAYERS: <span className="text-white">{onlineCount.roleplayers}</span></div>
      </div>

      {/* Notifications */}
      <div className="fixed top-4 right-4 flex flex-col gap-2 z-50">
        {notifications.map(note => (
          <div key={note.id} className={`px-4 py-3 border text-sm tracking-widest max-w-sm ${note.type === 'like' ? 'border-[#ffb000] text-[#ffb000] bg-black/90' : 'border-[#ff003c] text-[#ff003c] bg-black/90'}`}>
            &gt; {note.message}
          </div>
        ))}
      </div>
    </div>
  );
}
