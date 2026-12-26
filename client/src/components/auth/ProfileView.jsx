import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/context/ThemeContext';
import { api } from '@/services/api';
import { isWebAuthnSupported } from '@/lib/webauthn';
import { clearLocalListeningHistory, dispatchArchiveUpdated } from '@/lib/archiveStorage';
import NovelCover from '@/components/catalog/NovelCover';
import {
  IconUser,
  IconShield,
  IconBook,
  IconClock,
  IconPlay,
  IconPlus,
  IconSettings,
  IconMic,
  IconRefresh,
  IconCheck,
  IconX,
  IconTrash,
  IconLock,
} from '@/components/layout/icons';

function formatDurationMs(ms) {
  const safe = Math.max(0, Number(ms) || 0);
  const totalSec = Math.floor(safe / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export default function ProfileView({
  onOpenAuth,
  onNavigateHome,
  onNavigate,
  onSelectNovel,
  onSelectChapter,
  onOpenSettings,
  ttsEngine,
}) {
  const { user, role, isAuthenticated, isWriterOrAdmin, logout, registerWithPasskey, updateProfile } = useAuth();
  const themeCtx = useTheme();
  const theme = themeCtx?.theme || 'dark';

  const [activeTab, setActiveTab] = useState('overview'); // 'overview' | 'security' | 'studio'
  const [profileDetails, setProfileDetails] = useState(null);
  const [oauthAccounts, setOauthAccounts] = useState([]);
  const [authoredNovels, setAuthoredNovels] = useState([]);
  const [history, setHistory] = useState([]);
  const [passkeys, setPasskeys] = useState([]);

  const [loadingProfile, setLoadingProfile] = useState(false);
  const [loadingPasskeys, setLoadingPasskeys] = useState(false);

  // Edit profile state
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [editUsername, setEditUsername] = useState('');
  const [editAvatarUrl, setEditAvatarUrl] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState(null);

  // Passkey state
  const [passkeyMsg, setPasskeyMsg] = useState(null);
  const [addingPasskey, setAddingPasskey] = useState(false);

  // Password form state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState(null);

  const loadPasskeys = useCallback(async () => {
    if (!isAuthenticated) return;
    setLoadingPasskeys(true);
    try {
      const res = await api.auth.passkey.list();
      setPasskeys(Array.isArray(res?.passkeys) ? res.passkeys : []);
    } catch (_) {
      setPasskeys([]);
    } finally {
      setLoadingPasskeys(false);
    }
  }, [isAuthenticated]);

  const loadAccountData = useCallback(async () => {
    if (!isAuthenticated) return;
    setLoadingProfile(true);
    try {
      const [profRes, histRes] = await Promise.allSettled([
        typeof api.auth.profile?.get === 'function' ? api.auth.profile.get() : Promise.resolve(null),
        typeof api.playback?.history === 'function' ? api.playback.history() : Promise.resolve(null),
      ]);

      if (profRes.status === 'fulfilled' && profRes.value) {
        const val = profRes.value;
        if (val.user) {
          setProfileDetails(val.user);
          setEditUsername(val.user.username || '');
          setEditAvatarUrl(val.user.avatar_url || '');
        }
        setOauthAccounts(Array.isArray(val.oauthAccounts) ? val.oauthAccounts : []);
        setAuthoredNovels(Array.isArray(val.authoredNovels) ? val.authoredNovels : []);
      }

      if (histRes.status === 'fulfilled' && histRes.value) {
        setHistory(Array.isArray(histRes.value.history) ? histRes.value.history : []);
      }
    } finally {
      setLoadingProfile(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (user) {
      setEditUsername((prev) => prev || user.username || '');
      setEditAvatarUrl((prev) => prev || user.avatar_url || '');
    }
  }, [user]);

  useEffect(() => {
    loadPasskeys();
    loadAccountData();
  }, [loadPasskeys, loadAccountData]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setProfileMsg(null);
    const trimmedName = editUsername.trim();
    if (trimmedName.length < 3 || trimmedName.length > 50) {
      setProfileMsg({ type: 'err', text: 'Username must be between 3 and 50 characters.' });
      return;
    }

    setSavingProfile(true);
    try {
      const payload = {
        username: trimmedName,
        avatar_url: editAvatarUrl.trim() || null,
      };
      const res = typeof updateProfile === 'function'
        ? await updateProfile(payload)
        : await api.auth.profile.update(payload);

      const updatedUser = res?.user;
      if (res?.success === false) {
        setProfileMsg({ type: 'err', text: res.error || 'Could not update profile.' });
      } else if (updatedUser) {
        setProfileDetails((prev) => ({ ...(prev || {}), ...updatedUser }));
        setIsEditingProfile(false);
        setProfileMsg({ type: 'ok', text: 'Profile updated.' });
      } else {
        setProfileMsg({ type: 'err', text: res?.error || 'Could not update profile.' });
      }
    } catch (err) {
      setProfileMsg({ type: 'err', text: err?.message || 'Failed to update profile.' });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAddPasskey = async () => {
    setPasskeyMsg(null);
    setAddingPasskey(true);
    try {
      const res = await registerWithPasskey({});
      if (res?.success) {
        setPasskeyMsg({ type: 'ok', text: 'Passkey added! You can now sign in with one tap.' });
        await loadPasskeys();
      } else {
        setPasskeyMsg({ type: 'err', text: res?.error || 'Could not add passkey.' });
      }
    } finally {
      setAddingPasskey(false);
    }
  };

  const handleDeletePasskey = async (credId) => {
    setPasskeyMsg(null);
    try {
      await api.auth.passkey.remove(credId);
      setPasskeys((prev) => prev.filter((pk) => pk.credential_id !== credId));
      setPasskeyMsg({ type: 'ok', text: 'Passkey removed.' });
    } catch (err) {
      setPasskeyMsg({ type: 'err', text: err?.message || 'Failed to remove passkey.' });
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPasswordMsg(null);
    if (newPassword.length < 6) {
      setPasswordMsg({ type: 'err', text: 'New password must be at least 6 characters long.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordMsg({ type: 'err', text: 'New passwords do not match.' });
      return;
    }

    setSavingPassword(true);
    try {
      await api.auth.profile.changePassword({
        ...(hasPassword ? { currentPassword } : {}),
        newPassword,
      });
      setProfileDetails((prev) => ({ ...(prev || {}), has_password: true }));
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordMsg({ type: 'ok', text: hasPassword ? 'Password updated.' : 'Password set for your account.' });
    } catch (err) {
      setPasswordMsg({ type: 'err', text: err?.message || 'Failed to update password.' });
    } finally {
      setSavingPassword(false);
    }
  };

  const handleResumeHistory = (item) => {
    if (!item) return;
    if (item.chapter_id && typeof onSelectChapter === 'function') {
      onSelectChapter(
        {
          id: item.novel_id,
          title: item.novel_title,
          cover_object: item.cover_object,
          global_tone: item.global_tone,
          author_username: item.author_username,
        },
        {
          id: item.chapter_id,
          novel_id: item.novel_id,
          chapter_number: item.chapter_number || 1,
          title: item.chapter_title || `Chapter ${item.chapter_number || 1}`,
          total_duration_ms: item.total_duration_ms || 0,
        }
      );
      return;
    }
    onSelectNovel?.(item.novel_id);
  };

  const handleRemoveHistoryItem = async (novelId) => {
    try {
      await api.playback.removeHistory(novelId);
      clearLocalListeningHistory(novelId);
      dispatchArchiveUpdated();
      setHistory((prev) => prev.filter((h) => h.novel_id !== novelId));
    } catch (_) {}
  };

  const displayUser = profileDetails || user || {};
  const hasPassword = Boolean(profileDetails?.has_password);
  const activeTtsEngine =
    ttsEngine || (typeof localStorage !== 'undefined' && localStorage.getItem('synctone_tts_engine')) || 'msedge-tts';
  const activeParserEngine =
    (typeof localStorage !== 'undefined' && localStorage.getItem('synctone_parser_engine')) || 'heuristic';

  if (!isAuthenticated) {
    return (
      <div className="max-w-2xl mx-auto py-16 px-4 text-center space-y-6">
        <div className="w-16 h-16 mx-auto rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-strong)] flex items-center justify-center text-[var(--text-main)] shadow-sm">
          <IconUser className="w-8 h-8" />
        </div>
        <div className="space-y-2">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[10px] font-mono uppercase tracking-wider bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-sub)]">
            // MEMBER PROFILE
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold theme-heading font-serif">Your SyncTone Profile</h1>
          <p className="text-sm theme-muted max-w-md mx-auto">
            Sign in to resume books across devices, customize your profile, manage Passkeys &amp; linked logins, and access your Studio volumes.
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={() => onOpenAuth?.('login')}
            className="boxed-btn-primary px-6 py-2.5 rounded-full text-xs font-mono uppercase font-bold cursor-pointer hover:scale-[1.03] active:scale-[0.96] transition-all"
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => onOpenAuth?.('register')}
            className="boxed-btn px-6 py-2.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-card)] text-[var(--text-main)] text-xs font-mono uppercase font-medium hover:border-[var(--text-main)] transition-all cursor-pointer"
          >
            Create Account
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto py-6 sm:py-8 px-2 sm:px-4 space-y-6">
      {/* Profile Hero Header */}
      <section className="p-5 sm:p-6 rounded-2xl theme-surface border border-[var(--border-subtle)] shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            {displayUser.avatar_url ? (
              <img
                src={displayUser.avatar_url}
                alt={displayUser.username || 'User avatar'}
                className="w-16 h-16 rounded-2xl object-cover border border-[var(--border-strong)] shrink-0"
              />
            ) : (
              <div className="w-16 h-16 rounded-2xl bg-[var(--accent)]/15 border border-[var(--accent)]/30 flex items-center justify-center text-[var(--accent-text)] font-bold text-2xl shrink-0">
                {displayUser.username?.charAt(0)?.toUpperCase() || 'U'}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-bold theme-heading font-serif truncate">
                  {displayUser.username || 'Reader'}
                </h1>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono uppercase font-bold tracking-wider bg-[var(--bg-card)] text-[var(--accent-text)] border border-[var(--border-strong)]">
                  {role || 'reader'}
                </span>
              </div>
              <p className="text-xs theme-muted font-mono mt-0.5 truncate">{displayUser.email}</p>
              {profileDetails?.created_at && (
                <p className="text-[11px] theme-muted font-mono mt-1">
                  Member since {new Date(profileDetails.created_at).toLocaleDateString()}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setProfileMsg(null);
                setEditUsername(displayUser.username || '');
                setEditAvatarUrl(displayUser.avatar_url || '');
                setIsEditingProfile((prev) => !prev);
              }}
              className="boxed-btn px-4 py-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-card)] text-xs font-mono uppercase text-[var(--text-main)] hover:border-[var(--text-main)] transition cursor-pointer"
            >
              {isEditingProfile ? 'Cancel Edit' : 'Edit Profile'}
            </button>
            <button
              type="button"
              onClick={logout}
              className="px-4 py-2 rounded-full border border-[var(--border-subtle)] text-xs font-mono uppercase theme-muted hover:text-[var(--text-main)] hover:bg-[var(--bg-hover)] transition cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>

        {/* Inline Edit Profile Form */}
        {isEditingProfile && (
          <form onSubmit={handleSaveProfile} className="pt-4 border-t border-[var(--border-subtle)] space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="profile-username-input" className="block text-[11px] font-mono uppercase theme-muted mb-1">
                  Display Username
                </label>
                <input
                  id="profile-username-input"
                  type="text"
                  value={editUsername}
                  onChange={(e) => setEditUsername(e.target.value)}
                  minLength={3}
                  maxLength={50}
                  required
                  className="w-full px-3.5 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-strong)] text-xs font-mono text-[var(--text-main)] focus:outline-none focus:border-[var(--text-main)]"
                />
              </div>
              <div>
                <label htmlFor="profile-avatar-input" className="block text-[11px] font-mono uppercase theme-muted mb-1">
                  Avatar Image URL (Optional)
                </label>
                <input
                  id="profile-avatar-input"
                  type="text"
                  value={editAvatarUrl}
                  onChange={(e) => setEditAvatarUrl(e.target.value)}
                  placeholder="https://... or /covers/..."
                  className="w-full px-3.5 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-strong)] text-xs font-mono text-[var(--text-main)] focus:outline-none focus:border-[var(--text-main)]"
                />
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={savingProfile}
                className="boxed-btn-primary px-5 py-2 rounded-full text-xs font-mono uppercase font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <IconCheck className="w-3.5 h-3.5" />
                <span>{savingProfile ? 'Saving...' : 'Save Changes'}</span>
              </button>
            </div>
          </form>
        )}

        {profileMsg && (
          <div
            className={`p-3 rounded-xl text-xs font-medium border ${
              profileMsg.type === 'ok'
                ? 'bg-[var(--bg-surface)] border-[var(--border-strong)] text-[var(--text-main)]'
                : 'bg-[var(--danger)]/10 border-[var(--danger)]/30 text-[var(--danger)]'
            }`}
          >
            {profileMsg.text}
          </div>
        )}

        {/* Quick Live Stats Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[var(--border-subtle)]">
          <div className="p-3.5 rounded-xl theme-card border border-[var(--border-subtle)]">
            <div className="flex items-center gap-2 theme-muted text-[11px] font-mono uppercase mb-1">
              <IconClock className="w-3.5 h-3.5 text-[var(--accent-text)]" />
              <span>Books In Progress</span>
            </div>
            <p className="text-lg font-bold theme-heading font-mono">{history.length}</p>
          </div>
          <div className="p-3.5 rounded-xl theme-card border border-[var(--border-subtle)]">
            <div className="flex items-center gap-2 theme-muted text-[11px] font-mono uppercase mb-1">
              <IconShield className="w-3.5 h-3.5 text-[var(--accent-text)]" />
              <span>Active Passkeys</span>
            </div>
            <p className="text-lg font-bold theme-heading font-mono">{passkeys.length}</p>
          </div>
          <div className="p-3.5 rounded-xl theme-card border border-[var(--border-subtle)]">
            <div className="flex items-center gap-2 theme-muted text-[11px] font-mono uppercase mb-1">
              <IconBook className="w-3.5 h-3.5 text-[var(--accent-text)]" />
              <span>Published Volumes</span>
            </div>
            <p className="text-lg font-bold theme-heading font-mono">{authoredNovels.length}</p>
          </div>
        </div>
      </section>

      {/* Profile Sub-Tabs */}
      <div
        className="inline-flex p-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] gap-1 flex-wrap"
        role="tablist"
        aria-label="Profile sections"
      >
        {[
          { id: 'overview', label: 'Reading History' },
          { id: 'security', label: 'Security & Logins' },
          { id: 'studio', label: 'Studio & Preferences' },
        ].map((tab) => (
          <button
            key={tab.id}
            role="tab"
            type="button"
            aria-selected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`px-4 py-1.5 text-xs font-mono uppercase tracking-wider rounded-full transition cursor-pointer ${
              activeTab === tab.id
                ? 'bg-[var(--accent)] text-[var(--on-accent)] font-bold shadow-xs'
                : 'text-[var(--text-sub)] hover:text-[var(--text-main)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: READING & LISTENING HISTORY */}
      {activeTab === 'overview' && (
        <section className="p-5 sm:p-6 rounded-2xl theme-surface border border-[var(--border-subtle)] shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
            <div>
              <h2 className="text-sm font-bold theme-heading flex items-center gap-2">
                <IconClock className="w-4 h-4 text-[var(--accent-text)]" />
                <span>Continue Reading &amp; Listening</span>
              </h2>
              <p className="text-xs theme-muted mt-0.5">
                Synchronized chapter bookmarks and audio timestamps across your devices.
              </p>
            </div>
            <button
              type="button"
              onClick={loadAccountData}
              disabled={loadingProfile}
              className="boxed-btn p-2 rounded-full border border-[var(--border-subtle)] text-[var(--text-sub)] hover:text-[var(--text-main)] cursor-pointer"
              title="Refresh History"
              aria-label="Refresh History"
            >
              <IconRefresh className={`w-3.5 h-3.5 ${loadingProfile ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {loadingProfile && history.length === 0 ? (
            <p className="text-xs theme-muted font-mono py-4">Loading reading history...</p>
          ) : history.length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <IconBook className="w-8 h-8 mx-auto text-[var(--text-muted)] opacity-60" />
              <p className="text-xs theme-muted max-w-sm mx-auto">
                No reading history yet. Open any classic in the Library and start listening to save your spot automatically.
              </p>
              <button
                type="button"
                onClick={() => (onNavigateHome ? onNavigateHome() : onNavigate?.('catalog'))}
                className="boxed-btn-primary px-5 py-2 rounded-full text-xs font-mono uppercase cursor-pointer"
              >
                Browse Library
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {history.map((item) => {
                const durMs = Number(item.total_duration_ms || 0);
                const posMs = Number(item.position_ms || 0);
                const pct = durMs > 0 ? Math.min(100, Math.round((posMs / durMs) * 100)) : 0;
                return (
                  <div
                    key={item.id || `${item.novel_id}-${item.chapter_id}`}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-3.5 rounded-xl theme-card border border-[var(--border-subtle)] hover:border-[var(--border-strong)] transition"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-12 h-16 rounded-lg overflow-hidden shrink-0 border border-[var(--border-subtle)]">
                        <NovelCover
                          title={item.novel_title}
                          author={item.author_username}
                          coverUrl={item.cover_object}
                          id={item.novel_id}
                          hideEyebrow={true}
                          className="w-full h-full"
                        />
                      </div>
                      <div className="min-w-0 space-y-1">
                        <h3 className="text-sm font-bold theme-heading truncate">{item.novel_title}</h3>
                        <p className="text-xs font-mono theme-muted truncate">
                          Ch. {item.chapter_number || 1}: {item.chapter_title || 'Chapter'} · Segment {item.segment_order || 1}
                        </p>
                        <div className="flex items-center gap-2 text-[11px] font-mono theme-muted">
                          <span>
                            {formatDurationMs(posMs)}
                            {durMs > 0 ? ` / ${formatDurationMs(durMs)} (${pct}%)` : ''}
                          </span>
                          <span>•</span>
                          <span>{new Date(item.updated_at).toLocaleDateString()}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleResumeHistory(item)}
                        className="boxed-btn-primary px-4 py-1.5 rounded-full text-xs font-mono uppercase inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <IconPlay className="w-3 h-3" />
                        <span>Resume</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveHistoryItem(item.novel_id)}
                        className="p-1.5 rounded-full border border-[var(--border-subtle)] theme-muted hover:text-[var(--danger)] hover:border-[var(--danger)]/40 transition cursor-pointer"
                        title="Clear bookmark"
                        aria-label={`Remove ${item.novel_title} from history`}
                      >
                        <IconTrash className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 2: SECURITY & LOGINS (OAuth + Password + Passkeys) */}
      {activeTab === 'security' && (
        <div className="space-y-6">
          {/* Linked Accounts */}
          <section className="p-5 sm:p-6 rounded-2xl theme-surface border border-[var(--border-subtle)] shadow-sm space-y-4">
            <h2 className="text-sm font-bold theme-heading flex items-center gap-2 pb-3 border-b border-[var(--border-subtle)]">
              <IconLock className="w-4 h-4 text-[var(--accent-text)]" />
              <span>Sign-In Methods &amp; Linked Accounts</span>
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3.5 rounded-xl theme-card border border-[var(--border-subtle)] flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold theme-heading">Email &amp; Password</p>
                  <p className="text-[11px] theme-muted font-mono">{displayUser.email}</p>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono uppercase border border-[var(--border-strong)] text-[var(--text-main)]">
                  {hasPassword ? 'Configured' : 'Passwordless'}
                </span>
              </div>

              {oauthAccounts.length > 0 ? (
                oauthAccounts.map((oa) => (
                  <div
                    key={`${oa.provider}-${oa.provider_email}`}
                    className="p-3.5 rounded-xl theme-card border border-[var(--border-subtle)] flex items-center justify-between"
                  >
                    <div>
                      <p className="text-xs font-bold theme-heading capitalize">{oa.provider}</p>
                      <p className="text-[11px] theme-muted font-mono truncate max-w-[180px]">
                        {oa.provider_email || 'Linked'}
                      </p>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono uppercase bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[var(--text-main)]">
                      Linked
                    </span>
                  </div>
                ))
              ) : (
                <div className="p-3.5 rounded-xl theme-card border border-[var(--border-subtle)] flex items-center justify-between">
                  <div>
                    <p className="text-xs font-bold theme-heading">OAuth Providers</p>
                    <p className="text-[11px] theme-muted font-mono">Google</p>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono uppercase border border-[var(--border-subtle)] theme-muted">
                    Not linked
                  </span>
                </div>
              )}
            </div>

            {/* Set / Change Password Form */}
            <form onSubmit={handleChangePassword} className="pt-4 border-t border-[var(--border-subtle)] space-y-3">
              <h3 className="text-xs font-mono uppercase font-bold theme-heading">
                {hasPassword ? 'Change Password' : 'Set Account Password'}
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {hasPassword && (
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Current password"
                    required
                    className="px-3.5 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-strong)] text-xs font-mono text-[var(--text-main)] focus:outline-none focus:border-[var(--text-main)]"
                  />
                )}
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New password (min 6 chars)"
                  minLength={6}
                  required
                  className="px-3.5 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-strong)] text-xs font-mono text-[var(--text-main)] focus:outline-none focus:border-[var(--text-main)]"
                />
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Confirm new password"
                  minLength={6}
                  required
                  className="px-3.5 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-strong)] text-xs font-mono text-[var(--text-main)] focus:outline-none focus:border-[var(--text-main)]"
                />
              </div>
              {passwordMsg && (
                <p
                  className={`text-xs font-medium ${
                    passwordMsg.type === 'ok' ? 'text-[var(--text-main)]' : 'text-[var(--danger)]'
                  }`}
                >
                  {passwordMsg.text}
                </p>
              )}
              <button
                type="submit"
                disabled={savingPassword}
                className="boxed-btn px-4 py-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-card)] text-xs font-mono uppercase text-[var(--text-main)] hover:border-[var(--text-main)] transition cursor-pointer disabled:opacity-50"
              >
                {savingPassword ? 'Updating...' : hasPassword ? 'Update Password' : 'Set Password'}
              </button>
            </form>
          </section>

          {/* Security & Passkeys Management */}
          <section className="p-5 sm:p-6 rounded-2xl theme-surface border border-[var(--border-subtle)] shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
              <div>
                <h2 className="text-sm font-bold theme-heading flex items-center gap-2">
                  <IconShield className="w-4 h-4 text-[var(--accent-text)]" />
                  <span>Security &amp; Passkeys</span>
                </h2>
                <p className="text-xs theme-muted mt-0.5">
                  Sign in effortlessly with Touch ID, Face ID, Windows Hello, or a hardware security key.
                </p>
              </div>
              {isWebAuthnSupported() && (
                <button
                  type="button"
                  onClick={handleAddPasskey}
                  disabled={addingPasskey}
                  className="boxed-btn-primary px-4 py-2 rounded-full text-xs font-mono uppercase font-bold transition cursor-pointer disabled:opacity-50 shrink-0"
                >
                  {addingPasskey ? 'Follow Browser Prompt...' : '+ Add Passkey'}
                </button>
              )}
            </div>

            {passkeyMsg && (
              <div
                className={`p-3 rounded-xl text-xs font-medium border ${
                  passkeyMsg.type === 'ok'
                    ? 'bg-[var(--bg-surface)] border-[var(--border-strong)] text-[var(--text-main)]'
                    : 'bg-[var(--danger)]/10 border-[var(--danger)]/30 text-[var(--danger)]'
                }`}
              >
                {passkeyMsg.text}
              </div>
            )}

            {loadingPasskeys ? (
              <p className="text-xs theme-muted font-mono">Loading passkeys...</p>
            ) : passkeys.length === 0 ? (
              <p className="text-xs theme-muted">
                No passkeys registered on this account yet. Click &ldquo;+ Add Passkey&rdquo; above for passwordless sign-in.
              </p>
            ) : (
              <div className="space-y-2">
                {passkeys.map((pk) => (
                  <div
                    key={pk.credential_id}
                    className="flex items-center justify-between p-3 rounded-xl theme-card border border-[var(--border-subtle)]"
                  >
                    <div>
                      <p className="text-xs font-bold theme-heading">{pk.friendly_name || 'Device Passkey'}</p>
                      <p className="text-[11px] theme-muted font-mono">
                        {pk.backed_up ? 'Synced Passkey' : pk.device_type || 'Device Key'} • Added{' '}
                        {new Date(pk.created_at).toLocaleDateString()}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeletePasskey(pk.credential_id)}
                      className="px-3 py-1 rounded-full text-[11px] border border-[var(--border-strong)] theme-muted hover:text-[var(--danger)] hover:border-[var(--danger)]/50 transition cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: STUDIO & PREFERENCES */}
      {activeTab === 'studio' && (
        <div className="space-y-6">
          {/* My Uploaded Novels */}
          <section className="p-5 sm:p-6 rounded-2xl theme-surface border border-[var(--border-subtle)] shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
              <div>
                <h2 className="text-sm font-bold theme-heading flex items-center gap-2">
                  <IconBook className="w-4 h-4 text-[var(--accent-text)]" />
                  <span>My Uploaded Volumes</span>
                </h2>
                <p className="text-xs theme-muted mt-0.5">
                  Manuscripts and audiobooks published under your account.
                </p>
              </div>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('upload')}
                  className="boxed-btn-primary px-4 py-2 rounded-full text-xs font-mono uppercase inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <IconPlus className="w-3.5 h-3.5" />
                  <span>Upload Studio</span>
                </button>
              )}
            </div>

            {authoredNovels.length === 0 ? (
              <p className="text-xs theme-muted py-2">
                You have not published any novels yet. Launch Upload Studio to import an EPUB or PDF.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {authoredNovels.map((nov) => (
                  <button
                    key={nov.id}
                    type="button"
                    onClick={() => onSelectNovel?.(nov.id)}
                    className="flex items-center gap-3 p-3 rounded-xl theme-card border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-left transition cursor-pointer"
                  >
                    <div className="w-12 h-16 rounded-lg overflow-hidden shrink-0 border border-[var(--border-subtle)]">
                      <NovelCover
                        title={nov.title}
                        author={displayUser.username}
                        coverUrl={nov.cover_object}
                        id={nov.id}
                        hideEyebrow={true}
                        className="w-full h-full"
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <h3 className="text-xs font-bold theme-heading truncate">{nov.title}</h3>
                      <p className="text-[11px] font-mono theme-muted">
                        {nov.chapter_count || 0} chapters · {nov.channel || 'community'}
                      </p>
                      <span className="inline-block px-2 py-0.5 rounded-full text-[9px] font-mono uppercase border border-[var(--border-subtle)] theme-muted">
                        {nov.status || 'published'}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Studio Preferences Summary */}
          <section className="p-5 sm:p-6 rounded-2xl theme-surface border border-[var(--border-subtle)] shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
              <div>
                <h2 className="text-sm font-bold theme-heading flex items-center gap-2">
                  <IconMic className="w-4 h-4 text-[var(--accent-text)]" />
                  <span>Audio &amp; Reader Preferences</span>
                </h2>
                <p className="text-xs theme-muted mt-0.5">
                  Active voice synthesis engine, parser mode, and display theme on this device.
                </p>
              </div>
              {onOpenSettings && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="boxed-btn px-4 py-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-card)] text-xs font-mono uppercase inline-flex items-center gap-1.5 text-[var(--text-main)] hover:border-[var(--text-main)] transition cursor-pointer shrink-0"
                >
                  <IconSettings className="w-3.5 h-3.5" />
                  <span>Open Settings</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono">
              <div className="p-3.5 rounded-xl theme-card border border-[var(--border-subtle)]">
                <span className="block text-[10px] theme-muted uppercase mb-1">TTS Engine</span>
                <span className="font-bold theme-heading">{activeTtsEngine}</span>
              </div>
              <div className="p-3.5 rounded-xl theme-card border border-[var(--border-subtle)]">
                <span className="block text-[10px] theme-muted uppercase mb-1">Parser Engine</span>
                <span className="font-bold theme-heading">{activeParserEngine}</span>
              </div>
              <div className="p-3.5 rounded-xl theme-card border border-[var(--border-subtle)]">
                <span className="block text-[10px] theme-muted uppercase mb-1">Reader Theme</span>
                <span className="font-bold theme-heading capitalize">{theme}</span>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
