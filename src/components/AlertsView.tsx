import React, { useState } from 'react';
import {
  ArrowLeft,
  Bell,
  CheckCheck,
  MessageCircle,
  Phone,
  Send,
  Settings,
  Users,
  Video,
} from 'lucide-react';
import { POPULAR_LIVE_CREATORS } from '../data/showcaseFeed';
import type {
  DirectMessageItem,
  NotificationItem,
  UserProfile,
} from '../types/nexify';

export interface CallTargetContact {
  uid: string;
  handle: string;
  displayName: string;
  avatarUrl: string;
}

interface AlertsViewProps {
  currentUser: UserProfile;
  creators: UserProfile[];
  followedIds: Set<string>;
  notifications: NotificationItem[];
  directMessages: DirectMessageItem[];
  onMarkRead: (notifId: string) => Promise<void>;
  onSendMessage: (recipient: { uid: string; handle: string }, text: string) => Promise<void>;
  onFollowCreator: (uid: string, handle: string) => Promise<void>;
  onStartCall: (contact: CallTargetContact, mode: 'audio' | 'video', engine?: 'webrtc' | 'agora', customRoomId?: string) => void;
  onOpenSettings: () => void;
}

export const AlertsView: React.FC<AlertsViewProps> = ({
  currentUser,
  creators,
  followedIds,
  notifications,
  directMessages,
  onMarkRead,
  onSendMessage,
  onFollowCreator,
  onStartCall,
  onOpenSettings,
}) => {
  const [subTab, setSubTab] = useState<'alerts' | 'messages' | 'people' | 'settings'>('alerts');
  const [activeContact, setActiveContact] = useState<CallTargetContact | null>(null);
  const [messageInput, setMessageInput] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);
  const [joinRoomInput, setJoinRoomInput] = useState('');

  const contacts: Array<CallTargetContact & { online: boolean }> = [
    ...creators
      .filter((c) => c.uid !== currentUser.uid)
      .map((c) => ({
        uid: c.uid,
        handle: c.handle,
        displayName: c.displayName,
        avatarUrl: c.avatarUrl || '/assets/aistudio/file_000000003fc082118cb89e9aa0880d7f_7374322e.png',
        online: true,
      })),
    ...POPULAR_LIVE_CREATORS.filter((pc) => !creators.some((c) => c.uid === pc.hostId)).map((pc) => ({
      uid: pc.hostId,
      handle: pc.hostHandle,
      displayName: pc.hostName,
      avatarUrl: pc.avatarUrl,
      online: true,
    })),
  ];

  const getThreadMessages = (contactUid: string) =>
    directMessages.filter(
      (m) =>
        (m.senderId === currentUser.uid && m.recipientId === contactUid) ||
        (m.senderId === contactUid && m.recipientId === currentUser.uid)
    );

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeContact || !messageInput.trim() || sendingMsg) return;
    setSendingMsg(true);
    try {
      await onSendMessage({ uid: activeContact.uid, handle: activeContact.handle }, messageInput.trim());
      setMessageInput('');
    } finally {
      setSendingMsg(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 pt-4 pb-28 space-y-5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold font-display">Inbox &amp; Messages</h1>
          <p className="text-xs text-[#61556e] dark:text-white/60">
            Activity alerts, 1-on-1 direct chat, active creators &amp; calls.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenSettings}
          className="w-9 h-9 rounded-full bg-white/10 border border-white/15 flex items-center justify-center"
          aria-label="Notification Settings"
        >
          <Settings className="w-4 h-4" />
        </button>
      </div>

      {/* Active Creators Horizontal Strip */}
      <div className="flex items-center gap-3 overflow-x-auto no-scrollbar pb-1">
        {contacts.map((c) => (
          <button
            key={c.uid}
            type="button"
            onClick={() => {
              setActiveContact(c);
              setSubTab('messages');
            }}
            className="flex flex-col items-center gap-1.5 shrink-0 w-16"
          >
            <div className="relative">
              <img
                src={c.avatarUrl}
                alt={c.displayName}
                className="w-12 h-12 rounded-full object-cover border-2 border-pink-500"
                referrerPolicy="no-referrer"
              />
              {c.online && (
                <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-400 border-2 border-[#0e0714]" />
              )}
            </div>
            <span className="text-[11px] font-medium truncate w-full text-center">{c.displayName}</span>
          </button>
        ))}
      </div>

      {/* Sub-tabs matching Chat/Inbox screenshot */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
        {(
          [
            { id: 'alerts', label: `Alerts (${notifications.filter((n) => !n.read).length})`, icon: Bell },
            { id: 'messages', label: 'Messages', icon: MessageCircle },
            { id: 'people', label: 'People', icon: Users },
            { id: 'settings', label: 'Settings', icon: Settings },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                if (tab.id === 'settings') {
                  onOpenSettings();
                } else {
                  setSubTab(tab.id);
                }
              }}
              className={`px-4 py-2 rounded-full text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition ${
                subTab === tab.id ? 'bg-[#e6248e] text-white' : 'bg-white/10 text-white/75'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* ALERTS TAB */}
      {subTab === 'alerts' && (
        <>
          {notifications.length === 0 ? (
            <div className="rounded-3xl bg-white dark:bg-white/5 border border-black/10 dark:border-white/10 p-10 text-center space-y-2 shadow-sm dark:shadow-none">
              <Bell className="w-8 h-8 text-pink-500 dark:text-pink-400 mx-auto" />
              <div className="text-sm font-semibold">You&apos;re all caught up</div>
              <p className="text-xs text-[#61556e] dark:text-white/60">
                New gifts, delivery requests, bookings, and comments will appear here.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {notifications.map((n) => (
                <div
                  key={n.notifId}
                  className={`rounded-2xl border p-4 flex items-center justify-between gap-3 ${
                    n.read
                      ? 'bg-white dark:bg-white/5 border-black/10 dark:border-white/10'
                      : 'bg-pink-500/10 border-pink-500/35'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="text-xs font-semibold text-pink-600 dark:text-pink-300 capitalize">
                      {n.type} {n.actorHandle ? `· ${n.actorHandle}` : ''}
                    </div>
                    <p className="text-sm text-[#140c1c] dark:text-white/90">{n.message}</p>
                  </div>
                  {!n.read && (
                    <button
                      type="button"
                      onClick={() => onMarkRead(n.notifId)}
                      className="px-3 py-1.5 rounded-xl bg-black/5 hover:bg-black/10 dark:bg-white/10 dark:hover:bg-white/20 text-xs font-medium flex items-center gap-1 shrink-0"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      Read
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* MESSAGES TAB */}
      {subTab === 'messages' && (
        <div className="rounded-3xl bg-white/5 border border-white/10 overflow-hidden">
          {!activeContact ? (
            <div className="divide-y divide-white/10">
              {contacts.map((c) => {
                const thread = getThreadMessages(c.uid);
                const last = thread[thread.length - 1];
                return (
                  <button
                    key={c.uid}
                    type="button"
                    onClick={() => setActiveContact(c)}
                    className="w-full p-4 flex items-center justify-between gap-3 hover:bg-white/5 text-left transition"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={c.avatarUrl}
                        alt={c.displayName}
                        className="w-11 h-11 rounded-full object-cover shrink-0"
                        referrerPolicy="no-referrer"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-bold truncate">{c.displayName}</div>
                        <div className="text-xs text-white/60 truncate">
                          {last ? last.text : `Tap to chat with ${c.handle}`}
                        </div>
                      </div>
                    </div>
                    <span className="text-[11px] font-semibold text-pink-300 shrink-0">Chat</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-col h-[460px]">
              {/* Conversation Header */}
              <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 bg-black/30">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setActiveContact(null)}
                    className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center"
                    aria-label="Back to conversations"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <img
                    src={activeContact.avatarUrl}
                    alt={activeContact.displayName}
                    className="w-9 h-9 rounded-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-bold truncate">{activeContact.displayName}</div>
                    <div className="text-[11px] text-emerald-400">Active now · {activeContact.handle}</div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onStartCall(activeContact, 'audio', 'webrtc')}
                    className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center"
                    aria-label="Audio call"
                  >
                    <Phone className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartCall(activeContact, 'video', 'webrtc')}
                    className="w-9 h-9 rounded-full bg-pink-600/30 hover:bg-pink-600/50 border border-pink-500/40 flex items-center justify-center"
                    aria-label="Video call"
                  >
                    <Video className="w-4 h-4 text-pink-200" />
                  </button>
                </div>
              </div>

              {/* Message Thread */}
              <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
                {getThreadMessages(activeContact.uid).length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center text-xs text-white/55 space-y-2">
                    <MessageCircle className="w-8 h-8 text-pink-400" />
                    <p>Start a conversation with {activeContact.displayName}</p>
                  </div>
                ) : (
                  getThreadMessages(activeContact.uid).map((m) => {
                    const isMine = m.senderId === currentUser.uid;
                    return (
                      <div key={m.messageId} className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
                        <div
                          className={`max-w-[78%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed ${
                            isMine
                              ? 'bg-gradient-to-r from-pink-600 to-violet-600 text-white'
                              : 'bg-white/10 text-white/90'
                          }`}
                        >
                          {m.text}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Input */}
              <form onSubmit={handleSend} className="p-3 border-t border-white/10 flex items-center gap-2">
                <input
                  type="text"
                  value={messageInput}
                  onChange={(e) => setMessageInput(e.target.value)}
                  placeholder={`Message ${activeContact.displayName}...`}
                  className="flex-1 rounded-full bg-black/50 border border-white/15 px-4 py-2 text-xs text-white placeholder:text-white/45 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!messageInput.trim() || sendingMsg}
                  className="w-9 h-9 rounded-full bg-[#e6248e] flex items-center justify-center text-white disabled:opacity-50"
                  aria-label="Send message"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          )}
        </div>
      )}

      {/* PEOPLE TAB */}
      {subTab === 'people' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {contacts.map((c) => {
            const isFollowed = followedIds.has(c.uid);
            return (
              <div
                key={c.uid}
                className="rounded-2xl bg-white/5 border border-white/10 p-3.5 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={c.avatarUrl}
                    alt={c.displayName}
                    className="w-11 h-11 rounded-full object-cover shrink-0"
                    referrerPolicy="no-referrer"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-bold truncate">{c.displayName}</div>
                    <div className="text-xs text-white/60 truncate">{c.handle}</div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveContact(c);
                      setSubTab('messages');
                    }}
                    className="p-2 rounded-full bg-white/10 hover:bg-white/20"
                    aria-label="Message"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onFollowCreator(c.uid, c.handle)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold ${
                      isFollowed ? 'bg-white/20 text-white' : 'bg-[#e6248e] text-white'
                    }`}
                  >
                    {isFollowed ? 'Following' : 'Follow'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Real-Time WebRTC & Agora Call Room Launcher */}
      <div className="rounded-3xl bg-white/5 border border-white/10 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-sm font-bold font-display">Real-Time Voice &amp; Video Calls (WebRTC + Agora)</div>
            <div className="text-[11px] text-white/60">
              Start an encrypted call room or join a room code with another phone or browser.
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() =>
                onStartCall(
                  {
                    uid: `room_${Date.now()}`,
                    handle: '@nexify_call',
                    displayName: 'Instant Video Room',
                    avatarUrl: '/assets/aistudio/file_000000003fc082118cb89e9aa0880d7f_7374322e.png',
                  },
                  'video',
                  'webrtc',
                  joinRoomInput.trim() || undefined
                )
              }
              className="px-3 py-2 rounded-xl bg-[#e6248e] text-white text-xs font-bold flex items-center gap-1.5"
            >
              <Video className="w-3.5 h-3.5" />
              Video Call
            </button>
            <button
              type="button"
              onClick={() =>
                onStartCall(
                  {
                    uid: `room_${Date.now()}`,
                    handle: '@nexify_call',
                    displayName: 'Agora Voice / Video',
                    avatarUrl: '/assets/aistudio/file_000000003fc082118cb89e9aa0880d7f_7374322e.png',
                  },
                  'audio',
                  'agora',
                  joinRoomInput.trim() || undefined
                )
              }
              className="px-3 py-2 rounded-xl bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 text-xs font-bold flex items-center gap-1.5"
            >
              <Phone className="w-3.5 h-3.5" />
              Agora Call
            </button>
          </div>
        </div>
        <input
          type="text"
          value={joinRoomInput}
          onChange={(e) => setJoinRoomInput(e.target.value)}
          placeholder="Optional Call Room Code to join another device (e.g. nexify-room-123)"
          className="w-full rounded-xl bg-black/40 border border-white/15 px-3.5 py-2 text-xs text-white placeholder:text-white/45 focus:outline-none"
        />
      </div>
    </div>
  );
};
