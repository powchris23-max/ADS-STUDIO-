import React, { useEffect, useRef, useState } from 'react';
import AgoraRTC, {
  type IAgoraRTCClient,
  type ICameraVideoTrack,
  type IMicrophoneAudioTrack,
} from 'agora-rtc-sdk-ng';
import {
  Camera,
  CameraOff,
  Check,
  Copy,
  Mic,
  MicOff,
  PhoneOff,
  Radio,
  RefreshCw,
  ShieldCheck,
  Video,
  Volume2,
  X,
} from 'lucide-react';
import type { UserProfile } from '../types/nexify';

export interface ActiveCallSession {
  roomId: string;
  mode: 'audio' | 'video';
  direction: 'outgoing' | 'incoming';
  engine: 'webrtc' | 'agora';
  peer: {
    uid: string;
    handle: string;
    displayName: string;
    avatarUrl: string;
  };
}

interface CallStudioModalProps {
  session: ActiveCallSession | null;
  currentUser: UserProfile;
  publicAppUrl: string;
  sendRtcSignal: (msg: Record<string, unknown>) => void;
  subscribeRtcSignal: (handler: (msg: Record<string, unknown>) => void) => () => void;
  onClose: () => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

export const CallStudioModal: React.FC<CallStudioModalProps> = ({
  session,
  currentUser,
  publicAppUrl,
  sendRtcSignal,
  subscribeRtcSignal,
  onClose,
}) => {
  const [engine, setEngine] = useState<'webrtc' | 'agora'>(session?.engine || 'webrtc');
  const [callMode, setCallMode] = useState<'audio' | 'video'>(session?.mode || 'video');
  const [statusLabel, setStatusLabel] = useState('Connecting...');
  const [connectedSeconds, setConnectedSeconds] = useState(0);
  const [isPeerConnected, setIsPeerConnected] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [copiedRoomLink, setCopiedRoomLink] = useState(false);
  const [errorNote, setErrorNote] = useState<string | null>(null);

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);

  // Agora refs
  const localAgoraBoxRef = useRef<HTMLDivElement | null>(null);
  const remoteAgoraBoxRef = useRef<HTMLDivElement | null>(null);
  const agoraClientRef = useRef<IAgoraRTCClient | null>(null);
  const agoraAudioRef = useRef<IMicrophoneAudioTrack | null>(null);
  const agoraVideoRef = useRef<ICameraVideoTrack | null>(null);

  useEffect(() => {
    if (!session) return;
    setEngine(session.engine);
    setCallMode(session.mode);
    setConnectedSeconds(0);
    setIsPeerConnected(false);
    setMicMuted(false);
    setCamOff(session.mode === 'audio');
    setErrorNote(null);
  }, [session?.roomId, session?.engine, session?.mode]);

  useEffect(() => {
    if (!session || !isPeerConnected) return;
    const id = setInterval(() => setConnectedSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [session, isPeerConnected]);

  // WebRTC P2P engine
  useEffect(() => {
    if (!session || engine !== 'webrtc') return;
    let cancelled = false;

    const cleanupWebRtc = () => {
      sendRtcSignal({
        type: 'rtc:leave-room',
        roomId: session.roomId,
      });
      if (pcRef.current) {
        pcRef.current.close();
        pcRef.current = null;
      }
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
        localStreamRef.current = null;
      }
      pendingIceRef.current = [];
    };

    const initPeerConnection = (stream: MediaStream | null) => {
      const pc = new RTCPeerConnection(RTC_CONFIG);
      pcRef.current = pc;

      if (stream) {
        stream.getTracks().forEach((track) => {
          pc.addTrack(track, stream);
        });
      }

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          sendRtcSignal({
            type: 'rtc:ice-candidate',
            roomId: session.roomId,
            targetUid: session.peer.uid,
            candidate: ev.candidate.toJSON(),
          });
        }
      };

      pc.ontrack = (ev) => {
        const [remoteStream] = ev.streams;
        if (remoteVideoRef.current && remoteStream) {
          remoteVideoRef.current.srcObject = remoteStream;
          setIsPeerConnected(true);
          setStatusLabel('Connected (WebRTC P2P)');
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          setIsPeerConnected(true);
          setStatusLabel('Connected (WebRTC P2P)');
        } else if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
          setStatusLabel('Peer disconnected');
          setIsPeerConnected(false);
        }
      };

      return pc;
    };

    const createAndSendOffer = async () => {
      const pc = pcRef.current;
      if (!pc) return;
      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        sendRtcSignal({
          type: 'rtc:offer',
          roomId: session.roomId,
          targetUid: session.peer.uid,
          sdp: offer,
        });
      } catch {
        // Ignore offer race
      }
    };

    const flushPendingIce = async () => {
      const pc = pcRef.current;
      if (!pc || !pc.remoteDescription) return;
      while (pendingIceRef.current.length > 0) {
        const cand = pendingIceRef.current.shift();
        if (cand) {
          await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
        }
      }
    };

    const startWebRtc = async () => {
      setStatusLabel(session.direction === 'outgoing' ? 'Ringing peer...' : 'Joining call...');
      setErrorNote(null);

      let localStream: MediaStream | null = null;
      try {
        localStream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: callMode === 'video' ? { facingMode } : false,
        });
      } catch {
        try {
          localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
          setErrorNote('Camera unavailable — continuing with voice audio.');
        } catch {
          setErrorNote('Microphone/camera permission needed on this device to transmit media.');
        }
      }

      if (cancelled) {
        localStream?.getTracks().forEach((t) => t.stop());
        return;
      }

      localStreamRef.current = localStream;
      if (localVideoRef.current && localStream) {
        localVideoRef.current.srcObject = localStream;
      }

      initPeerConnection(localStream);

      sendRtcSignal({
        type: 'rtc:join-room',
        roomId: session.roomId,
        uid: currentUser.uid,
        handle: currentUser.handle,
        displayName: currentUser.displayName,
        avatarUrl: currentUser.avatarUrl,
      });

      if (session.direction === 'outgoing' && session.peer.uid && !session.peer.uid.startsWith('room_')) {
        sendRtcSignal({
          type: 'rtc:call-invite',
          roomId: session.roomId,
          targetUid: session.peer.uid,
          mode: callMode,
          engine: 'webrtc',
        });
      }
    };

    const unsubSignal = subscribeRtcSignal(async (msg) => {
      if (cancelled) return;
      const msgType = String(msg.type || '');
      const msgRoom = String(msg.roomId || '');
      if (msgRoom && msgRoom !== session.roomId) return;

      if (msgType === 'rtc:peer-offline') {
        setStatusLabel('Waiting in Call Room (share link to connect any device)');
      } else if (msgType === 'rtc:peer-joined' || msgType === 'rtc:call-accept') {
        setStatusLabel('Negotiating WebRTC P2P...');
        await createAndSendOffer();
      } else if (msgType === 'rtc:call-reject') {
        setStatusLabel('Call declined');
        setErrorNote(`${session.peer.displayName} declined the call.`);
      } else if (msgType === 'rtc:hangup' || msgType === 'rtc:peer-left') {
        setStatusLabel('Peer left the call');
        setIsPeerConnected(false);
      } else if (msgType === 'rtc:offer' && msg.sdp && pcRef.current) {
        try {
          await pcRef.current.setRemoteDescription(new RTCSessionDescription(msg.sdp as RTCSessionDescriptionInit));
          await flushPendingIce();
          const answer = await pcRef.current.createAnswer();
          await pcRef.current.setLocalDescription(answer);
          sendRtcSignal({
            type: 'rtc:answer',
            roomId: session.roomId,
            targetUid: String(msg.fromUid || session.peer.uid),
            sdp: answer,
          });
        } catch {
          // Ignore SDP error
        }
      } else if (msgType === 'rtc:answer' && msg.sdp && pcRef.current) {
        try {
          await pcRef.current.setRemoteDescription(new RTCSessionDescription(msg.sdp as RTCSessionDescriptionInit));
          await flushPendingIce();
        } catch {
          // Ignore SDP error
        }
      } else if (msgType === 'rtc:ice-candidate' && msg.candidate && pcRef.current) {
        const cand = msg.candidate as RTCIceCandidateInit;
        if (pcRef.current.remoteDescription) {
          await pcRef.current.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
        } else {
          pendingIceRef.current.push(cand);
        }
      }
    });

    startWebRtc();

    return () => {
      cancelled = true;
      unsubSignal();
      cleanupWebRtc();
    };
  }, [session?.roomId, engine, callMode, facingMode]);

  // Agora RTC SDK engine
  useEffect(() => {
    if (!session || engine !== 'agora') return;
    let cancelled = false;

    const cleanupAgora = async () => {
      if (agoraAudioRef.current) {
        agoraAudioRef.current.stop();
        agoraAudioRef.current.close();
        agoraAudioRef.current = null;
      }
      if (agoraVideoRef.current) {
        agoraVideoRef.current.stop();
        agoraVideoRef.current.close();
        agoraVideoRef.current = null;
      }
      if (agoraClientRef.current) {
        await agoraClientRef.current.leave().catch(() => {});
        agoraClientRef.current = null;
      }
    };

    const startAgora = async () => {
      setStatusLabel('Connecting Agora Cloud RTC...');
      setErrorNote(null);
      try {
        const resp = await fetch('/api/agora/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            channelName: session.roomId,
            uid: currentUser.uid,
          }),
        });
        const cfg = (await resp.json()) as {
          configured?: boolean;
          appId?: string;
          token?: string | null;
          channelName?: string;
          error?: string;
        };

        if (cancelled) return;

        if (!cfg.configured || !cfg.appId) {
          setStatusLabel('Agora App ID required');
          setErrorNote(
            cfg.error ||
              'Add AGORA_APP_ID (and optional AGORA_APP_CERTIFICATE) in Secrets to join via Agora Cloud, or switch to WebRTC P2P above.'
          );
          return;
        }

        AgoraRTC.setLogLevel(3);
        const client = AgoraRTC.createClient({ mode: 'rtc', codec: 'vp8' });
        agoraClientRef.current = client;

        client.on('user-published', async (remoteUser, mediaType) => {
          await client.subscribe(remoteUser, mediaType);
          if (mediaType === 'video' && remoteAgoraBoxRef.current) {
            remoteUser.videoTrack?.play(remoteAgoraBoxRef.current);
          }
          if (mediaType === 'audio') {
            remoteUser.audioTrack?.play();
          }
          setIsPeerConnected(true);
          setStatusLabel('Connected (Agora Cloud SDK)');
        });

        client.on('user-left', () => {
          setStatusLabel('Peer left Agora channel');
          setIsPeerConnected(false);
        });

        await client.join(cfg.appId, cfg.channelName || session.roomId, cfg.token || null, currentUser.uid);

        const micTrack = await AgoraRTC.createMicrophoneAudioTrack();
        agoraAudioRef.current = micTrack;

        if (callMode === 'video') {
          const camTrack = await AgoraRTC.createCameraVideoTrack();
          agoraVideoRef.current = camTrack;
          if (localAgoraBoxRef.current) {
            camTrack.play(localAgoraBoxRef.current);
          }
          await client.publish([micTrack, camTrack]);
        } else {
          await client.publish([micTrack]);
        }

        if (!cancelled) {
          setStatusLabel('In Agora Channel · Waiting for peer');
        }
      } catch (err) {
        if (!cancelled) {
          setErrorNote(err instanceof Error ? err.message : 'Unable to start Agora RTC session.');
          setStatusLabel('Agora connection error');
        }
      }
    };

    startAgora();

    return () => {
      cancelled = true;
      void cleanupAgora();
    };
  }, [session?.roomId, engine, callMode]);

  if (!session) return null;

  const toggleMute = async () => {
    const next = !micMuted;
    setMicMuted(next);
    if (engine === 'webrtc') {
      localStreamRef.current?.getAudioTracks().forEach((t) => {
        t.enabled = !next;
      });
    } else if (agoraAudioRef.current) {
      await agoraAudioRef.current.setEnabled(!next).catch(() => {});
    }
  };

  const toggleCamera = async () => {
    const next = !camOff;
    setCamOff(next);
    if (engine === 'webrtc') {
      localStreamRef.current?.getVideoTracks().forEach((t) => {
        t.enabled = !next;
      });
    } else if (agoraVideoRef.current) {
      await agoraVideoRef.current.setEnabled(!next).catch(() => {});
    }
  };

  const handleHangup = () => {
    sendRtcSignal({
      type: 'rtc:hangup',
      roomId: session.roomId,
      targetUid: session.peer.uid,
    });
    onClose();
  };

  const roomShareUrl = `${publicAppUrl}/?call=${encodeURIComponent(session.roomId)}&mode=${callMode}&engine=${engine}`;

  const copyRoomInvite = async () => {
    try {
      await navigator.clipboard.writeText(roomShareUrl);
      setCopiedRoomLink(true);
      setTimeout(() => setCopiedRoomLink(false), 2000);
    } catch {
      // Ignore clipboard restriction
    }
  };

  return (
    <div className="fixed inset-0 z-[70] bg-[#07030c]/95 nx-glass text-white flex flex-col">
      {/* Top Engine & Room Bar */}
      <div className="px-4 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-3 bg-black/40">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src={session.peer.avatarUrl || '/assets/aistudio/file_000000003fc082118cb89e9aa0880d7f_7374322e.png'}
            alt={session.peer.displayName}
            className="w-9 h-9 rounded-full object-cover border border-pink-400"
            referrerPolicy="no-referrer"
          />
          <div className="min-w-0">
            <div className="text-sm font-bold truncate flex items-center gap-1.5">
              {session.peer.displayName}
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            </div>
            <div className="text-[11px] text-pink-300 font-mono-num truncate">
              {statusLabel}
              {isPeerConnected &&
                ` · ${Math.floor(connectedSeconds / 60)}:${String(connectedSeconds % 60).padStart(2, '0')}`}
            </div>
          </div>
        </div>

        {/* Engine Switcher: WebRTC P2P vs Agora SDK */}
        <div className="flex items-center gap-1.5 rounded-full bg-white/10 p-1 border border-white/15">
          <button
            type="button"
            onClick={() => setEngine('webrtc')}
            className={`px-3 py-1 rounded-full text-[11px] font-bold transition ${
              engine === 'webrtc' ? 'bg-[#e6248e] text-white' : 'text-white/70 hover:text-white'
            }`}
          >
            WebRTC P2P
          </button>
          <button
            type="button"
            onClick={() => setEngine('agora')}
            className={`px-3 py-1 rounded-full text-[11px] font-bold transition ${
              engine === 'agora' ? 'bg-cyan-500 text-black' : 'text-white/70 hover:text-white'
            }`}
          >
            Agora SDK
          </button>
        </div>

        <button
          type="button"
          onClick={handleHangup}
          className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center"
          aria-label="Close Call"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Video / Voice Stage */}
      <div className="relative flex-1 flex items-center justify-center p-4 overflow-hidden">
        {/* Remote Video Surface */}
        {engine === 'webrtc' ? (
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            className={`w-full h-full max-w-4xl rounded-3xl object-cover bg-black/70 border border-white/10 ${
              isPeerConnected && callMode === 'video' ? 'block' : 'hidden'
            }`}
          />
        ) : (
          <div
            ref={remoteAgoraBoxRef}
            className={`w-full h-full max-w-4xl rounded-3xl overflow-hidden bg-black/70 border border-white/10 ${
              isPeerConnected && callMode === 'video' ? 'block' : 'hidden'
            }`}
          />
        )}

        {/* Waiting / Audio-Only Center Card */}
        {(!isPeerConnected || callMode === 'audio') && (
          <div className="flex flex-col items-center text-center space-y-4 max-w-md z-10">
            <div className="relative">
              <img
                src={session.peer.avatarUrl || '/assets/aistudio/file_000000003fc082118cb89e9aa0880d7f_7374322e.png'}
                alt={session.peer.displayName}
                className="w-28 h-28 rounded-full object-cover border-2 border-pink-400 shadow-2xl shadow-pink-600/30"
                referrerPolicy="no-referrer"
              />
              <span className="absolute -bottom-1 right-1 px-2 py-0.5 rounded-full bg-[#e6248e] text-[10px] font-bold flex items-center gap-1">
                <Radio className="w-3 h-3 animate-pulse" />
                {engine === 'webrtc' ? 'WebRTC' : 'Agora'}
              </span>
            </div>
            <div>
              <h2 className="text-xl font-extrabold font-display">{session.peer.displayName}</h2>
              <p className="text-xs text-white/70 mt-1">{statusLabel}</p>
            </div>

            {errorNote && (
              <div className="rounded-2xl bg-amber-500/15 border border-amber-400/35 px-4 py-3 text-xs text-amber-100 space-y-2">
                <p>{errorNote}</p>
                {engine === 'agora' && (
                  <button
                    type="button"
                    onClick={() => setEngine('webrtc')}
                    className="px-3 py-1.5 rounded-full bg-[#e6248e] text-white font-bold text-[11px]"
                  >
                    Switch to WebRTC P2P Now
                  </button>
                )}
              </div>
            )}

            {/* Cross-device Call Room Link */}
            <div className="w-full rounded-2xl bg-white/5 border border-white/15 p-3 space-y-2">
              <div className="text-[11px] text-white/65">
                Call Room <span className="font-mono-num text-pink-300">{session.roomId}</span> — open this link on a second phone/browser to connect live:
              </div>
              <button
                type="button"
                onClick={copyRoomInvite}
                className="w-full py-2 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold flex items-center justify-center gap-2"
              >
                {copiedRoomLink ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedRoomLink ? 'Call Invite Link Copied!' : 'Copy Cross-Device Call Link'}
              </button>
            </div>
          </div>
        )}

        {/* Local Self-View Picture-in-Picture */}
        {callMode === 'video' && !camOff && (
          <div className="absolute bottom-4 right-4 w-28 sm:w-36 aspect-[3/4] rounded-2xl overflow-hidden border-2 border-white/40 bg-black shadow-2xl z-20">
            {engine === 'webrtc' ? (
              <video ref={localVideoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
            ) : (
              <div ref={localAgoraBoxRef} className="w-full h-full" />
            )}
          </div>
        )}
      </div>

      {/* Bottom Call Controls */}
      <div className="px-4 py-5 border-t border-white/10 bg-black/50 flex items-center justify-center gap-4">
        <button
          type="button"
          onClick={toggleMute}
          className={`w-12 h-12 rounded-full flex items-center justify-center transition ${
            micMuted ? 'bg-rose-500/30 border border-rose-400 text-rose-200' : 'bg-white/15 hover:bg-white/25'
          }`}
          aria-label="Toggle Microphone"
        >
          {micMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
        </button>

        <button
          type="button"
          onClick={() => {
            if (callMode === 'audio') {
              setCallMode('video');
              setCamOff(false);
            } else {
              void toggleCamera();
            }
          }}
          className={`w-12 h-12 rounded-full flex items-center justify-center transition ${
            camOff || callMode === 'audio'
              ? 'bg-white/10 border border-white/20 text-white/60'
              : 'bg-white/15 hover:bg-white/25'
          }`}
          aria-label="Toggle Camera"
        >
          {camOff || callMode === 'audio' ? <CameraOff className="w-5 h-5" /> : <Camera className="w-5 h-5" />}
        </button>

        {engine === 'webrtc' && callMode === 'video' && (
          <button
            type="button"
            onClick={() => setFacingMode((m) => (m === 'user' ? 'environment' : 'user'))}
            className="w-12 h-12 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center"
            aria-label="Flip Camera"
          >
            <RefreshCw className="w-5 h-5" />
          </button>
        )}

        <button
          type="button"
          onClick={handleHangup}
          className="w-14 h-14 rounded-full bg-rose-600 hover:bg-rose-500 flex items-center justify-center shadow-lg shadow-rose-600/30"
          aria-label="End Call"
        >
          <PhoneOff className="w-6 h-6" />
        </button>

        <button
          type="button"
          onClick={() => setCallMode((m) => (m === 'video' ? 'audio' : 'video'))}
          className="w-12 h-12 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center"
          aria-label="Switch Voice or Video"
        >
          {callMode === 'video' ? <Volume2 className="w-5 h-5" /> : <Video className="w-5 h-5" />}
        </button>
      </div>
    </div>
  );
};
