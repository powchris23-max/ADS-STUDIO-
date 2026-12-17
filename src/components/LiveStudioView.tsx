import React, { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Briefcase,
  Camera,
  Cast,
  Copy,
  Crown,
  DollarSign,
  Flashlight,
  Gamepad2,
  Gift,
  HeartHandshake,
  Mic,
  MicOff,
  Monitor,
  Palette,
  Radio,
  RefreshCw,
  Send,
  Settings2,
  Share2,
  Sliders,
  Sparkles,
  Target,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, isFirestoreNetworkError, OperationType } from '../firebase';
import { LIVE_GIFTS, POPULAR_LIVE_CREATORS } from '../data/showcaseFeed';
import type { LiveMessageItem, LiveStreamItem, UserProfile } from '../types/nexify';
import type { CheckoutPlan } from './SubscriptionCheckoutModal';

interface LiveStudioViewProps {
  currentUser: UserProfile;
  liveStreams: LiveStreamItem[];
  onUpdateServiceBio?: (serviceBio: string) => Promise<void> | void;
  onSwitchToCreate?: (mode: 'camera' | 'create') => void;
  onOpenCheckout: (
    plan: CheckoutPlan,
    onPaid?: () => Promise<void>
  ) => void;
}

export const LiveStudioView: React.FC<LiveStudioViewProps> = ({
  currentUser,
  liveStreams,
  onUpdateServiceBio,
  onSwitchToCreate,
  onOpenCheckout,
}) => {
  const [activeStream, setActiveStream] = useState<LiveStreamItem | null>(null);
  const [isHosting, setIsHosting] = useState(false);
  const [streamTitle, setStreamTitle] = useState('Please leave a follow');
  const [streamCategory, setStreamCategory] = useState('Live');
  const [liveMode, setLiveMode] = useState<'voice' | 'camera' | 'studio' | 'gaming'>('camera');
  const [liveGoal, setLiveGoal] = useState('10 Neon Roses');
  const [showServiceBioModal, setShowServiceBioModal] = useState(false);
  const [serviceBioInput, setServiceBioInput] = useState(currentUser.serviceBio || 'Creator Studio Consultations, Brand Shoots & Music Drops');
  const [showServiceHint, setShowServiceHint] = useState(true);
  const [showAdvancedTools, setShowAdvancedTools] = useState(false);
  const [showPollModal, setShowPollModal] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('Which sound drop next?');
  const [pollOptions, setPollOptions] = useState<[string, string]>(['Restart - Justin99', 'Afro House Beat']);
  const [activePoll, setActivePoll] = useState<{ question: string; options: [string, string]; votes: [number, number] } | null>(null);
  const [studioNotice, setStudioNotice] = useState<string | null>(null);
  const [muxStream, setMuxStream] = useState<{
    configured?: boolean;
    streamId?: string;
    rtmpUrl?: string;
    streamKey?: string;
    playbackId?: string;
    hlsPlaybackUrl?: string;
    message?: string;
  } | null>(null);
  const [muxLoading, setMuxLoading] = useState(false);

  const [coHostEnabled, setCoHostEnabled] = useState(false);
  const [neonFilter, setNeonFilter] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [flashOn, setFlashOn] = useState(false);
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedVideoId, setSelectedVideoId] = useState('');
  const [selectedAudioId, setSelectedAudioId] = useState('');

  const [messages, setMessages] = useState<LiveMessageItem[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [viewerCount, setViewerCount] = useState(1);
  const [showGiftDrawer, setShowGiftDrawer] = useState(false);
  const [floatingGift, setFloatingGift] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  const stopCamera = () => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    setCameraReady(false);
  };

  useEffect(() => {
    if (navigator.mediaDevices?.enumerateDevices) {
      navigator.mediaDevices
        .enumerateDevices()
        .then((list) => {
          setVideoDevices(list.filter((d) => d.kind === 'videoinput'));
          setAudioDevices(list.filter((d) => d.kind === 'audioinput'));
        })
        .catch(() => {});
    }
    return () => {
      stopCamera();
      wsRef.current?.close();
    };
  }, []);

  // Connect WebSocket + Firestore live chat when watching/hosting a room
  useEffect(() => {
    if (!activeStream) return;

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws/live`);
    wsRef.current = ws;

    ws.onerror = () => {
      // Handled gracefully; Firestore live chat remains active
    };

    ws.onopen = () => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: 'room:join',
            roomId: activeStream.streamId,
            handle: currentUser.handle,
          })
        );
      }
    };

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data) as Record<string, unknown>;
        if (data.type === 'room:presence' && typeof data.viewerCount === 'number') {
          setViewerCount(Math.max(1, data.viewerCount));
        } else if (data.type === 'room:cohost') {
          setCoHostEnabled(Boolean(data.coHostEnabled));
        } else if (data.type === 'room:chat' && data.giftName) {
          setFloatingGift(`${String(data.giftName)} from ${String(data.handle)}`);
          setTimeout(() => setFloatingGift(null), 2200);
        }
      } catch {
        // Ignore
      }
    };

    if (!auth.currentUser || activeStream.isLocalTester) {
      setMessages([
        {
          messageId: `welcome_${activeStream.streamId}`,
          senderId: activeStream.hostId,
          senderHandle: activeStream.hostHandle,
          text: `Welcome to ${activeStream.title}! Say hi or send a gift.`,
          giftAmountUsd: 0,
        },
      ]);
      return () => {
        ws.close();
      };
    }

    const msgPath = `liveStreams/${activeStream.streamId}/messages`;
    const q = query(
      collection(db, msgPath),
      where('createdAt', '>', Timestamp.fromMillis(0)),
      orderBy('createdAt', 'asc'),
      limit(60)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setMessages(snap.docs.map((d) => d.data() as LiveMessageItem));
      },
      (err) => {
        if (isFirestoreNetworkError(err)) {
          console.warn('Firestore offline on live messages listener.');
          return;
        }
        handleFirestoreError(err, OperationType.LIST, msgPath);
      }
    );

    return () => {
      ws.close();
      unsub();
    };
  }, [activeStream, currentUser.handle]);

  const attachLiveMedia = async (nextFacing: 'user' | 'environment' = facingMode) => {
    stopCamera();
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        video: selectedVideoId ? { deviceId: { exact: selectedVideoId } } : { facingMode: nextFacing },
        audio: selectedAudioId ? { deviceId: { exact: selectedAudioId } } : true,
      });
      mediaStreamRef.current = media;
      if (videoRef.current) {
        videoRef.current.srcObject = media;
      }
      setCameraReady(true);
      navigator.mediaDevices
        .enumerateDevices()
        .then((list) => {
          setVideoDevices(list.filter((d) => d.kind === 'videoinput'));
          setAudioDevices(list.filter((d) => d.kind === 'audioinput'));
        })
        .catch(() => {});
    } catch {
      setCameraReady(false);
    }
  };

  const toggleLiveFlash = async () => {
    const next = !flashOn;
    setFlashOn(next);
    const track = mediaStreamRef.current?.getVideoTracks()[0];
    if (track && 'applyConstraints' in track) {
      try {
        await track.applyConstraints({
          advanced: [{ torch: next } as unknown as MediaTrackConstraintSet],
        });
      } catch {
        // Torch unsupported
      }
    }
  };

  const startLiveBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = streamTitle.trim() || `${currentUser.displayName}'s Live Room`;
    const streamId = `live_${currentUser.uid}_${Date.now()}`;

    await attachLiveMedia(facingMode);

    const newStream: LiveStreamItem = {
      streamId,
      hostId: currentUser.uid,
      hostHandle: currentUser.handle,
      hostAvatar: currentUser.avatarUrl || '',
      title,
      category: streamCategory,
      soundTitle: 'Live Studio Audio',
      status: 'live',
      viewerCount: 1,
      giftsTotalUsd: 0,
      coHostEnabled: false,
      ...(muxStream?.playbackId ? { muxPlaybackId: muxStream.playbackId } : {}),
      ...(!auth.currentUser ? { isLocalTester: true } : {}),
    };

    if (!auth.currentUser) {
      setIsHosting(true);
      setActiveStream(newStream);
      return;
    }

    try {
      await setDoc(doc(db, 'liveStreams', streamId), {
        ...newStream,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setIsHosting(true);
      setActiveStream(newStream);
    } catch (err) {
      if (isFirestoreNetworkError(err)) {
        setIsHosting(true);
        setActiveStream({ ...newStream, isLocalTester: true });
        return;
      }
      handleFirestoreError(err, OperationType.CREATE, `liveStreams/${streamId}`);
    }
  };

  const endLiveBroadcast = async () => {
    stopCamera();
    if (activeStream && isHosting && auth.currentUser && !activeStream.isLocalTester) {
      try {
        await updateDoc(doc(db, 'liveStreams', activeStream.streamId), {
          status: 'ended',
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `liveStreams/${activeStream.streamId}`);
      }
    }
    setIsHosting(false);
    setActiveStream(null);
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeStream || !chatInput.trim()) return;
    const text = chatInput.trim().slice(0, 240);
    setChatInput('');
    const messageId = `lm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'room:chat',
          roomId: activeStream.streamId,
          handle: currentUser.handle,
          text,
        })
      );
    }

    if (!auth.currentUser || activeStream.isLocalTester) {
      setMessages((prev) => [
        ...prev,
        {
          messageId,
          senderId: currentUser.uid,
          senderHandle: currentUser.handle,
          text,
          giftAmountUsd: 0,
        },
      ]);
      return;
    }

    try {
      await setDoc(doc(db, 'liveStreams', activeStream.streamId, 'messages', messageId), {
        messageId,
        senderId: currentUser.uid,
        senderHandle: currentUser.handle,
        text,
        giftAmountUsd: 0,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      if (isFirestoreNetworkError(err)) {
        setMessages((prev) => [
          ...prev,
          {
            messageId,
            senderId: currentUser.uid,
            senderHandle: currentUser.handle,
            text,
            giftAmountUsd: 0,
          },
        ]);
        return;
      }
      handleFirestoreError(err, OperationType.CREATE, `liveStreams/${activeStream.streamId}/messages`);
    }
  };

  const handleSendGift = (gift: (typeof LIVE_GIFTS)[number]) => {
    if (!activeStream) return;
    setShowGiftDrawer(false);

    onOpenCheckout(
      {
        planId: gift.id,
        title: `Send ${gift.emoji} ${gift.name} to ${activeStream.hostHandle}`,
        description: 'Live gift settled via Nexify payment rails.',
        amountUsd: gift.priceUsd,
        txType: 'gift',
        recipientId: activeStream.hostId,
      },
      async () => {
        const messageId = `gift_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({
              type: 'room:chat',
              roomId: activeStream.streamId,
              handle: currentUser.handle,
              text: `Sent ${gift.emoji} ${gift.name} ($${gift.priceUsd.toFixed(2)})`,
              giftName: `${gift.emoji} ${gift.name}`,
              giftAmountUsd: gift.priceUsd,
            })
          );
        }
        if (!auth.currentUser || activeStream.isLocalTester) {
          setMessages((prev) => [
            ...prev,
            {
              messageId,
              senderId: currentUser.uid,
              senderHandle: currentUser.handle,
              text: `Sent ${gift.emoji} ${gift.name}`,
              giftName: gift.name,
              giftAmountUsd: gift.priceUsd,
            },
          ]);
          setFloatingGift(`${gift.emoji} ${gift.name} from ${currentUser.handle}`);
          setTimeout(() => setFloatingGift(null), 2200);
          return;
        }
        try {
          await setDoc(doc(db, 'liveStreams', activeStream.streamId, 'messages', messageId), {
            messageId,
            senderId: currentUser.uid,
            senderHandle: currentUser.handle,
            text: `Sent ${gift.emoji} ${gift.name}`,
            giftName: gift.name,
            giftAmountUsd: gift.priceUsd,
            createdAt: serverTimestamp(),
          });
          await updateDoc(doc(db, 'liveStreams', activeStream.streamId), {
            giftsTotalUsd: (activeStream.giftsTotalUsd || 0) + gift.priceUsd,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `liveStreams/${activeStream.streamId}`);
        }
      }
    );
  };

  const toggleMic = () => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = micMuted;
      });
    }
    setMicMuted((m) => !m);
  };

  const toggleCoHost = async () => {
    if (!activeStream) return;
    const next = !coHostEnabled;
    setCoHostEnabled(next);
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({ type: 'room:cohost', roomId: activeStream.streamId, coHostEnabled: next })
      );
    }
    if (isHosting && auth.currentUser && !activeStream.isLocalTester) {
      await updateDoc(doc(db, 'liveStreams', activeStream.streamId), {
        coHostEnabled: next,
        updatedAt: serverTimestamp(),
      });
    }
  };

  if (activeStream) {
    return (
      <div className="max-w-5xl mx-auto px-4 pt-3 pb-28">
        <div className="relative rounded-3xl overflow-hidden bg-black border border-white/15 h-[76vh] flex flex-col justify-between">
          {/* Video Canvas */}
          {isHosting && cameraReady ? (
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`absolute inset-0 w-full h-full object-cover ${
                neonFilter ? 'saturate-150 hue-rotate-15 contrast-115' : ''
              }`}
            />
          ) : (
            <img
              src={activeStream.hostAvatar || '/src/assets/images/creator_gamer_stream_1797410489314.jpg'}
              alt={activeStream.hostHandle}
              className={`absolute inset-0 w-full h-full object-cover ${
                neonFilter ? 'saturate-150 hue-rotate-15 contrast-115' : ''
              }`}
              referrerPolicy="no-referrer"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/15 to-black/60" />

          {/* Floating Gift Toast */}
          {floatingGift && (
            <div className="absolute top-24 left-1/2 -translate-x-1/2 z-30 animate-nx-gift px-4 py-2 rounded-full bg-gradient-to-r from-pink-600 to-amber-500 text-white text-xs font-bold shadow-xl">
              {floatingGift}
            </div>
          )}

          {/* Top Live Controls */}
          <div className="relative z-10 p-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 bg-black/55 nx-glass rounded-full px-3 py-1.5 border border-white/15">
              <span className="px-2 py-0.5 rounded-full bg-rose-600 text-[10px] font-bold uppercase tracking-wide flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                LIVE
              </span>
              <span className="text-xs font-semibold truncate max-w-[140px]">{activeStream.hostHandle}</span>
              <span className="text-[11px] text-white/70 font-mono-num flex items-center gap-1">
                <Users className="w-3 h-3" />
                {viewerCount}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {isHosting && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const next = facingMode === 'user' ? 'environment' : 'user';
                      setFacingMode(next);
                      attachLiveMedia(next);
                    }}
                    className="w-9 h-9 rounded-full bg-black/60 flex items-center justify-center border border-white/15"
                    aria-label="Flip Live Camera"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={toggleLiveFlash}
                    className={`w-9 h-9 rounded-full flex items-center justify-center border border-white/15 ${
                      flashOn ? 'bg-amber-500 text-black' : 'bg-black/60'
                    }`}
                    aria-label="Toggle Live Flash"
                  >
                    <Flashlight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={toggleMic}
                    className="w-9 h-9 rounded-full bg-black/60 flex items-center justify-center border border-white/15"
                    aria-label="Toggle Mic"
                  >
                    {micMuted ? <MicOff className="w-4 h-4 text-rose-400" /> : <Mic className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setNeonFilter((v) => !v)}
                    className={`w-9 h-9 rounded-full flex items-center justify-center border border-white/15 ${
                      neonFilter ? 'bg-pink-600' : 'bg-black/60'
                    }`}
                    aria-label="Neon Beauty Filter"
                  >
                    <Sparkles className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={toggleCoHost}
                    className={`px-3 h-9 rounded-full text-xs font-semibold flex items-center gap-1 border border-white/15 ${
                      coHostEnabled ? 'bg-violet-600' : 'bg-black/60'
                    }`}
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    Co-Host
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={endLiveBroadcast}
                className="w-9 h-9 rounded-full bg-rose-600 flex items-center justify-center"
                aria-label="Leave or End Live"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Live Chat, Active Poll & Gift Bar */}
          <div className="relative z-10 p-4 space-y-3">
            {activePoll && (
              <div className="rounded-2xl bg-black/75 nx-glass border border-white/20 p-3 space-y-2 max-w-sm">
                <div className="text-xs font-bold text-cyan-300 flex items-center justify-between">
                  <span>LIVE Poll: {activePoll.question}</span>
                  <button
                    type="button"
                    onClick={() => setActivePoll(null)}
                    className="text-white/50 hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {activePoll.options.map((opt, idx) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() =>
                        setActivePoll((prev) =>
                          prev
                            ? {
                                ...prev,
                                votes:
                                  idx === 0
                                    ? [prev.votes[0] + 1, prev.votes[1]]
                                    : [prev.votes[0], prev.votes[1] + 1],
                              }
                            : null
                        )
                      }
                      className="rounded-xl bg-white/10 hover:bg-pink-500/30 border border-white/15 p-2 text-left text-[11px]"
                    >
                      <div className="font-semibold truncate">{opt}</div>
                      <div className="text-white/60 font-mono-num">{activePoll.votes[idx]} votes</div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="max-h-44 overflow-y-auto space-y-1.5 pr-2">
              {messages.map((m) => (
                <div
                  key={m.messageId}
                  className={`inline-block max-w-[85%] rounded-xl px-3 py-1.5 text-xs ${
                    m.giftAmountUsd > 0
                      ? 'bg-gradient-to-r from-pink-600/80 to-amber-500/80 font-semibold'
                      : 'bg-black/55 nx-glass'
                  }`}
                >
                  <span className="text-pink-300 font-semibold mr-1.5">{m.senderHandle}:</span>
                  <span className="text-white">{m.text}</span>
                </div>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <form onSubmit={handleSendChat} className="flex-1 flex items-center gap-2">
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Say something live..."
                  className="flex-1 rounded-full bg-black/60 border border-white/20 px-4 py-2.5 text-xs text-white focus:outline-none focus:border-pink-500"
                />
                <button
                  type="submit"
                  className="w-10 h-10 rounded-full bg-white/15 flex items-center justify-center"
                  aria-label="Send live chat"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>

              <button
                type="button"
                onClick={() => setShowPollModal(true)}
                className="w-10 h-10 rounded-full bg-white/15 border border-white/20 flex items-center justify-center"
                title="Live Poll"
              >
                <BarChart3 className="w-4 h-4 text-cyan-300" />
              </button>

              <button
                type="button"
                onClick={() => setShowGiftDrawer((v) => !v)}
                className="px-4 h-10 rounded-full bg-gradient-to-r from-pink-600 to-amber-500 text-xs font-bold flex items-center gap-1.5 shrink-0"
              >
                <Gift className="w-4 h-4" />
                Gift
              </button>
            </div>

            {showGiftDrawer && (
              <div className="rounded-2xl bg-[#160b1d]/95 border border-white/15 p-3 grid grid-cols-5 gap-2">
                {LIVE_GIFTS.map((gift) => (
                  <button
                    key={gift.id}
                    type="button"
                    onClick={() => handleSendGift(gift)}
                    className="rounded-xl bg-white/5 hover:bg-pink-500/20 border border-white/10 p-2 flex flex-col items-center gap-1 text-center transition"
                  >
                    <span className="text-xl">{gift.emoji}</span>
                    <span className="text-[10px] font-medium truncate w-full">{gift.name}</span>
                    <span className="text-[10px] font-mono-num text-amber-300">${gift.priceUsd.toFixed(2)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  const allActiveStreams = [
    ...liveStreams,
    ...POPULAR_LIVE_CREATORS.filter((p) => !liveStreams.some((l) => l.streamId === p.streamId)).map((p) => ({
      streamId: p.streamId,
      hostId: p.hostId,
      hostHandle: p.hostHandle,
      hostAvatar: p.avatarUrl,
      title: p.title,
      category: p.category,
      status: 'live' as const,
      viewerCount: p.viewerCount,
      giftsTotalUsd: 24.5,
      coHostEnabled: true,
      isLocalTester: true,
    })),
  ];

  return (
    <div className="max-w-5xl mx-auto px-4 pt-3 pb-28 space-y-6">
      {/* Pre-LIVE Studio Card matching IMG-20261217-WA0052 & Advanced LIVE Studio screenshot */}
      <form
        onSubmit={startLiveBroadcast}
        className="rounded-3xl bg-gradient-to-b from-[#170f1e] via-[#110a17] to-[#08050b] border border-white/15 p-4 sm:p-5 space-y-4 shadow-2xl"
      >
        {/* Top Row: Scaled LIVE Rewards */}
        <div className="flex items-center justify-between gap-2">
          <div className="px-3 py-1.5 rounded-full bg-white/10 border border-white/15 text-xs font-bold flex items-center gap-1.5 text-amber-200">
            <DollarSign className="w-3.5 h-3.5 text-amber-400" />
            Scaled LIVE Rewards
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-white/70">
            <span className="px-2.5 py-1 rounded-full bg-white/10">{liveMode === 'studio' ? 'LIVE Studio' : 'HD Stream'}</span>
          </div>
        </div>

        {/* Service Bio Banner + Tooltip */}
        {showServiceHint && (
          <div className="rounded-2xl bg-white/10 border border-white/15 p-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#fe2c55] to-violet-600 flex items-center justify-center shrink-0">
                <Briefcase className="w-4 h-4 text-white" />
              </div>
              <span className="text-xs text-white/90 font-medium">
                Set up a professional LIVE to connect with more potential clients.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowServiceHint(false)}
              className="text-white/50 hover:text-white shrink-0"
              aria-label="Dismiss hint"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="flex items-center justify-end">
          <button
            type="button"
            onClick={() => setShowServiceBioModal(true)}
            className="px-3 py-1.5 rounded-xl bg-[#00d2ff] text-black text-[11px] font-bold shadow-md hover:opacity-90"
          >
            Activate your service bio
          </button>
        </div>

        {studioNotice && (
          <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/35 px-3 py-2 text-xs text-emerald-200">
            {studioNotice}
          </div>
        )}

        {/* Primary 2-Row LIVE Tool Icons (Flip, Beautify, Effects, Settings, Service+, Design, Fan Club, Interact, Share, Promote) */}
        <div className="grid grid-cols-5 gap-2">
          {[
            {
              label: 'Flip',
              icon: RefreshCw,
              active: facingMode === 'environment',
              action: () => setFacingMode((m) => (m === 'user' ? 'environment' : 'user')),
            },
            {
              label: 'Beautify',
              icon: Sparkles,
              active: neonFilter,
              action: () => setNeonFilter((v) => !v),
            },
            {
              label: 'Effects',
              icon: Sliders,
              active: flashOn,
              action: () => setFlashOn((v) => !v),
            },
            {
              label: 'Settings',
              icon: Settings2,
              active: showAdvancedTools,
              action: () => setShowAdvancedTools((v) => !v),
            },
            {
              label: 'Service+',
              icon: Briefcase,
              active: Boolean(currentUser.serviceBio),
              action: () => setShowServiceBioModal(true),
            },
            {
              label: 'Design',
              icon: Palette,
              active: false,
              action: () => setStudioNotice('Stream overlay theme updated to Neon Velvet.'),
            },
            {
              label: 'Fan Club',
              icon: Crown,
              active: false,
              action: () => setStudioNotice('Fan Club badges active for returning viewers!'),
            },
            {
              label: 'Interact',
              icon: UserPlus,
              active: coHostEnabled,
              action: () => setCoHostEnabled((v) => !v),
            },
            {
              label: 'Share',
              icon: Share2,
              active: false,
              action: () => {
                const url = `${window.location.origin.replace('://ais-dev-', '://ais-pre-')}/?live=1`;
                navigator.clipboard.writeText(url).catch(() => {});
                setStudioNotice('Live invite link copied! Send via WhatsApp or Social.');
              },
            },
            {
              label: 'Promote',
              icon: RocketLikeIcon,
              active: false,
              action: () =>
                onOpenCheckout({
                  planId: 'live_promote_boost',
                  title: 'Promote Your LIVE Room',
                  description: 'Feature your LIVE room across For You and Popular LIVE search.',
                  amountUsd: 1.99,
                  txType: 'boost',
                }),
            },
          ].map((tool) => {
            const Icon = tool.icon;
            return (
              <button
                key={tool.label}
                type="button"
                onClick={tool.action}
                className={`rounded-2xl p-2 flex flex-col items-center gap-1 text-[10px] font-medium border transition ${
                  tool.active
                    ? 'bg-[#fe2c55]/20 border-[#fe2c55] text-pink-200'
                    : 'bg-white/5 border-white/10 text-white/80 hover:bg-white/10'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="truncate w-full text-center">{tool.label}</span>
              </button>
            );
          })}
        </div>

        {/* Expandable LIVE Studio Row (Tips, Play Together, Poll, Landscape, Camera, Cast, Share camera) */}
        {showAdvancedTools && (
          <div className="rounded-2xl bg-black/40 border border-white/10 p-3 space-y-3">
            <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
              {[
                {
                  label: 'Tips',
                  icon: HeartHandshake,
                  action: () => setStudioNotice('Viewer Tips & Paid Gifts enabled ($0.50 - $15.00).'),
                },
                {
                  label: 'Play Together',
                  icon: Gamepad2,
                  action: () => {
                    setCoHostEnabled(true);
                    setStudioNotice('Play Together co-host lobby ready for squad invites!');
                  },
                },
                {
                  label: 'Poll',
                  icon: BarChart3,
                  action: () => setShowPollModal(true),
                },
                {
                  label: 'Landscape',
                  icon: Monitor,
                  action: () => setStudioNotice('16:9 Landscape Studio orientation armed.'),
                },
                {
                  label: 'Camera',
                  icon: Camera,
                  action: () => setLiveMode('camera'),
                },
                {
                  label: 'Cast',
                  icon: Cast,
                  action: () => setStudioNotice('Casting stream preview ready for external display.'),
                },
                {
                  label: 'Share cam',
                  icon: Video,
                  action: () => setStudioNotice('Multi-camera share signal ready.'),
                },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.label}
                    type="button"
                    onClick={item.action}
                    className="rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 p-2 flex flex-col items-center gap-1 text-[10px]"
                  >
                    <Icon className="w-4 h-4 text-cyan-300" />
                    <span className="truncate w-full text-center">{item.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <select
                value={selectedVideoId}
                onChange={(e) => setSelectedVideoId(e.target.value)}
                className="w-full rounded-xl bg-black/50 border border-white/15 px-3 py-2 text-xs text-white"
              >
                <option value="">Camera: Default HD ({facingMode === 'user' ? 'Front' : 'Rear'})</option>
                {videoDevices.map((d, i) => (
                  <option key={d.deviceId || i} value={d.deviceId}>
                    {d.label || `Camera ${i + 1}`}
                  </option>
                ))}
              </select>
              <select
                value={selectedAudioId}
                onChange={(e) => setSelectedAudioId(e.target.value)}
                className="w-full rounded-xl bg-black/50 border border-white/15 px-3 py-2 text-xs text-white"
              >
                <option value="">Mic: Default Studio Microphone</option>
                {audioDevices.map((d, i) => (
                  <option key={d.deviceId || i} value={d.deviceId}>
                    {d.label || `Microphone ${i + 1}`}
                  </option>
                ))}
              </select>
            </div>

            {/* Mux Live Streaming RTMP & HLS Studio */}
            <div className="rounded-xl bg-white/5 border border-white/10 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Radio className="w-3.5 h-3.5 text-rose-400" />
                  Mux Live Streaming (RTMP + HLS)
                </div>
                <button
                  type="button"
                  disabled={muxLoading}
                  onClick={async () => {
                    setMuxLoading(true);
                    try {
                      const res = await fetch('/api/mux/live-stream', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ title: streamTitle }),
                      });
                      const data = await res.json();
                      setMuxStream(data);
                      if (data.configured && data.playbackId) {
                        setStudioNotice(`Mux HLS Live Stream armed (${data.playbackId}).`);
                      } else {
                        setStudioNotice(data.message || 'Add MUX_TOKEN_ID & MUX_TOKEN_SECRET for RTMP ingest.');
                      }
                    } catch {
                      setStudioNotice('Unable to reach Mux Live endpoint.');
                    } finally {
                      setMuxLoading(false);
                    }
                  }}
                  className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-[11px] font-semibold text-rose-200 disabled:opacity-50"
                >
                  {muxLoading ? 'Creating...' : muxStream?.playbackId ? 'Refresh Mux Key' : 'Get RTMP Key'}
                </button>
              </div>
              {muxStream && (
                <div className="text-[11px] space-y-1 text-white/80">
                  {muxStream.configured && muxStream.streamKey ? (
                    <>
                      <div className="flex items-center justify-between gap-2 bg-black/40 rounded-lg px-2 py-1">
                        <span className="truncate font-mono text-[10px]">
                          RTMP: {muxStream.rtmpUrl}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(muxStream.rtmpUrl || '');
                            setStudioNotice('RTMP ingest URL copied.');
                          }}
                          className="text-cyan-300 shrink-0"
                          title="Copy RTMP URL"
                        >
                          <Copy className="w-3 h-3" />
                        </button>
                      </div>
                      <div className="flex items-center justify-between gap-2 bg-black/40 rounded-lg px-2 py-1">
                        <span className="truncate font-mono text-[10px]">
                          Key: {muxStream.streamKey.slice(0, 8)}••••
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(muxStream.streamKey || '');
                            setStudioNotice('Mux stream key copied.');
                          }}
                          className="text-cyan-300 shrink-0"
                          title="Copy Stream Key"
                        >
                          <Copy className="w-3 h-3" />
                        </button>
                      </div>
                      {muxStream.hlsPlaybackUrl && (
                        <div className="text-[10px] text-emerald-300 truncate">
                          HLS: {muxStream.hlsPlaybackUrl}
                        </div>
                      )}
                    </>
                  ) : (
                    <p className="text-[10px] text-amber-200/90">
                      {muxStream.message || 'Configure MUX_TOKEN_ID and MUX_TOKEN_SECRET in Secrets to mint live RTMP keys.'}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Title Row ("Please leave a follow") + Topic + LIVE Goal */}
        <div className="rounded-2xl bg-white/5 border border-white/10 p-3 space-y-2.5">
          <input
            type="text"
            value={streamTitle}
            onChange={(e) => setStreamTitle(e.target.value)}
            placeholder="Please leave a follow"
            className="w-full bg-transparent text-sm font-semibold text-white placeholder:text-white/45 focus:outline-none"
          />
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/10 text-xs">
            <select
              value={streamCategory}
              onChange={(e) => setStreamCategory(e.target.value)}
              className="rounded-xl bg-black/50 border border-white/15 px-3 py-1.5 text-xs text-white"
            >
              <option value="Live">+ Select topic (Live)</option>
              <option value="Music">Topic: Music</option>
              <option value="Gaming">Topic: Gaming</option>
              <option value="Business">Topic: Business & Service</option>
              <option value="Comedy">Topic: Comedy</option>
            </select>

            <button
              type="button"
              onClick={() => {
                const goals = ['10 Neon Roses', '25 Studio Mics', '$50 Creator Goal', '100 New Followers'];
                const next = goals[(goals.indexOf(liveGoal) + 1) % goals.length];
                setLiveGoal(next);
              }}
              className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 flex items-center gap-1.5 text-pink-200 font-medium"
            >
              <Target className="w-3.5 h-3.5" />
              LIVE goal: {liveGoal}
            </button>
          </div>
        </div>

        {/* Vibrant Red Go LIVE Pill CTA */}
        <button
          type="submit"
          className="w-full py-3.5 rounded-full bg-[#fe2c55] hover:opacity-95 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-lg shadow-rose-600/30 transition"
        >
          <Radio className="w-4 h-4" />
          Go LIVE
        </button>

        {/* Sub Mode Switcher: Voice chat | Device camera | LIVE Studio | Mobile gaming */}
        <div className="flex items-center justify-center gap-4 overflow-x-auto no-scrollbar text-[11px] font-semibold pt-1">
          {(
            [
              { id: 'voice', label: 'Voice chat' },
              { id: 'camera', label: 'Device camera' },
              { id: 'studio', label: 'LIVE Studio' },
              { id: 'gaming', label: 'Mobile gaming' },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                setLiveMode(m.id);
                if (m.id === 'studio') setShowAdvancedTools(true);
              }}
              className={`whitespace-nowrap pb-1 border-b-2 transition ${
                liveMode === m.id ? 'border-white text-white' : 'border-transparent text-white/55'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* Bottom Cross-Navigation Bar: CAMERA | CREATE | LIVE */}
        <div className="flex items-center justify-center gap-7 text-xs font-bold pt-1 border-t border-white/10">
          <button
            type="button"
            onClick={() => onSwitchToCreate?.('camera')}
            className="text-white/55 hover:text-white pt-2"
          >
            CAMERA
          </button>
          <button
            type="button"
            onClick={() => onSwitchToCreate?.('create')}
            className="text-white/55 hover:text-white pt-2"
          >
            CREATE
          </button>
          <span className="text-white border-b-2 border-[#fe2c55] pb-0.5 pt-2">LIVE</span>
        </div>
      </form>

      {/* Active Live Rooms */}
      <div className="space-y-3">
        <h2 className="text-base font-bold font-display">Popular & Active LIVE Streams</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {allActiveStreams.map((stream) => (
            <button
              key={stream.streamId}
              type="button"
              onClick={() => {
                setIsHosting(stream.hostId === currentUser.uid);
                setActiveStream(stream);
              }}
              className="rounded-3xl overflow-hidden bg-white/5 border border-white/10 text-left group"
            >
              <div className="relative aspect-[4/3]">
                <img
                  src={stream.hostAvatar || '/src/assets/images/creator_gamer_stream_1797410489314.jpg'}
                  alt={stream.hostHandle}
                  className="w-full h-full object-cover group-hover:scale-105 transition"
                  referrerPolicy="no-referrer"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-transparent to-black/40" />
                <div className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-[#fe2c55] text-[10px] font-bold">
                  LIVE · {stream.hostHandle}
                </div>
                <div className="absolute bottom-3 left-3 right-3">
                  <div className="text-sm font-bold truncate">{stream.title}</div>
                  <div className="text-xs text-white/70 font-mono-num">
                    {stream.viewerCount.toLocaleString()} watching · ${stream.giftsTotalUsd.toFixed(2)} gifts
                  </div>
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Activate Service Bio Modal */}
      {showServiceBioModal && (
        <div className="fixed inset-0 z-50 bg-black/80 nx-glass flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#140c1a] border border-white/15 p-5 text-white space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold font-display">Activate Service Bio</h3>
              <button
                type="button"
                onClick={() => setShowServiceBioModal(false)}
                className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-white/65">
              Display your booking services, consulting rates, or wholesale brand offer to LIVE viewers.
            </p>
            <textarea
              rows={3}
              value={serviceBioInput}
              onChange={(e) => setServiceBioInput(e.target.value)}
              className="w-full rounded-xl bg-black/50 border border-white/15 p-3 text-xs text-white focus:outline-none focus:border-cyan-400"
            />
            <button
              type="button"
              onClick={async () => {
                await onUpdateServiceBio?.(serviceBioInput.trim());
                setShowServiceBioModal(false);
                setStudioNotice('Service Bio activated for your LIVE viewers!');
              }}
              className="w-full py-3 rounded-xl bg-[#00d2ff] text-black text-xs font-bold"
            >
              Save & Activate Service Bio
            </button>
          </div>
        </div>
      )}

      {/* Create LIVE Poll Modal */}
      {showPollModal && (
        <div className="fixed inset-0 z-50 bg-black/80 nx-glass flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-3xl bg-[#140c1a] border border-white/15 p-5 text-white space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold font-display">Create LIVE Audience Poll</h3>
              <button
                type="button"
                onClick={() => setShowPollModal(false)}
                className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              value={pollQuestion}
              onChange={(e) => setPollQuestion(e.target.value)}
              placeholder="Poll Question"
              className="w-full rounded-xl bg-black/50 border border-white/15 px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={pollOptions[0]}
              onChange={(e) => setPollOptions([e.target.value, pollOptions[1]])}
              placeholder="Option 1"
              className="w-full rounded-xl bg-black/50 border border-white/15 px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={pollOptions[1]}
              onChange={(e) => setPollOptions([pollOptions[0], e.target.value])}
              placeholder="Option 2"
              className="w-full rounded-xl bg-black/50 border border-white/15 px-3 py-2 text-xs"
            />
            <button
              type="button"
              onClick={() => {
                setActivePoll({
                  question: pollQuestion.trim() || 'Vote Now',
                  options: [pollOptions[0] || 'Yes', pollOptions[1] || 'No'],
                  votes: [1, 0],
                });
                setShowPollModal(false);
                setStudioNotice('Poll ready! Start or return to your LIVE room.');
              }}
              className="w-full py-2.5 rounded-xl bg-[#fe2c55] text-white text-xs font-bold"
            >
              Launch Poll
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

const RocketLikeIcon: React.FC<{ className?: string }> = ({ className }) => (
  <Sparkles className={className} />
);

