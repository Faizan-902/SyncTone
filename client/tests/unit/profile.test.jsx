import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { AuthContext } from '@/context/AuthContext';
import { ThemeContext } from '@/context/ThemeContext';
import { api } from '@/services/api';
import ProfileView from '@/components/auth/ProfileView';

function renderProfileView(props = {}, authOverrides = {}) {
  const defaultAuth = {
    user: {
      id: 'u-1',
      username: 'sherlock_fan',
      email: 'fan@synctone.test',
      role: 'writer',
      avatar_url: null,
    },
    role: 'writer',
    isAuthenticated: true,
    isWriterOrAdmin: true,
    logout: vi.fn(),
    registerWithPasskey: vi.fn().mockResolvedValue({ success: true }),
    updateProfile: vi.fn().mockResolvedValue({
      success: true,
      user: {
        id: 'u-1',
        username: 'baker_street_reader',
        email: 'fan@synctone.test',
        role: 'writer',
        avatar_url: null,
      },
    }),
    ...authOverrides,
  };

  return {
    auth: defaultAuth,
    ...render(
      <AuthContext.Provider value={defaultAuth}>
        <ThemeContext.Provider value={{ theme: 'dark', cycleTheme: vi.fn(), setTheme: vi.fn() }}>
          <ProfileView
            onOpenAuth={vi.fn()}
            onNavigateHome={vi.fn()}
            onNavigate={vi.fn()}
            onSelectNovel={vi.fn()}
            onSelectChapter={vi.fn()}
            onOpenSettings={vi.fn()}
            ttsEngine="msedge-tts"
            {...props}
          />
        </ThemeContext.Provider>
      </AuthContext.Provider>
    ),
  };
}

describe('ProfileView Tab & Account Management', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders Member Profile Sign-In CTA when unauthenticated', () => {
    const onOpenAuth = vi.fn();
    renderProfileView({ onOpenAuth }, { user: null, role: null, isAuthenticated: false, isWriterOrAdmin: false });

    expect(screen.getByText(/Your SyncTone Profile/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));
    expect(onOpenAuth).toHaveBeenCalledWith('login');

    fireEvent.click(screen.getByRole('button', { name: 'Create Account' }));
    expect(onOpenAuth).toHaveBeenCalledWith('register');
  });

  it('loads reading history and resumes playback in Reader when Resume is clicked', async () => {
    vi.spyOn(api.auth.profile, 'get').mockResolvedValue({
      user: {
        id: 'u-1',
        username: 'sherlock_fan',
        email: 'fan@synctone.test',
        role: 'writer',
        has_password: true,
        created_at: '2026-01-10T00:00:00Z',
      },
      oauthAccounts: [{ provider: 'google', provider_email: 'fan@gmail.com' }],
      passkeyCount: 1,
      authoredNovels: [
        {
          id: 'nov-owned',
          title: 'The Baker Street Notes',
          channel: 'community',
          status: 'published',
          chapter_count: 3,
        },
      ],
    });
    vi.spyOn(api.playback, 'history').mockResolvedValue({
      history: [
        {
          id: 'hist-1',
          novel_id: 'nov-1',
          novel_title: 'The Adventures of Sherlock Holmes',
          chapter_id: 'ch-1',
          chapter_number: 2,
          chapter_title: 'The Red-Headed League',
          segment_order: 5,
          position_ms: 45000,
          total_duration_ms: 90000,
          updated_at: '2026-12-01T00:00:00Z',
        },
      ],
    });
    vi.spyOn(api.auth.passkey, 'list').mockResolvedValue({
      passkeys: [
        {
          credential_id: 'pk-1',
          friendly_name: 'MacBook Touch ID',
          backed_up: true,
          created_at: '2026-11-20T00:00:00Z',
        },
      ],
    });

    const onSelectChapter = vi.fn();
    const onSelectNovel = vi.fn();
    const removeHistorySpy = vi.spyOn(api.playback, 'removeHistory').mockResolvedValue({ ok: true, deleted: true });

    const { auth } = renderProfileView({ onSelectChapter, onSelectNovel });

    await waitFor(() => {
      expect(screen.getByText('The Adventures of Sherlock Holmes')).toBeInTheDocument();
      expect(screen.getByText(/0:45 \/ 1:30 \(50%\)/)).toBeInTheDocument();
    });

    // Resume invokes onSelectChapter with novel and chapter payloads
    fireEvent.click(screen.getByRole('button', { name: /Resume/i }));
    expect(onSelectChapter).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'nov-1', title: 'The Adventures of Sherlock Holmes' }),
      expect.objectContaining({ id: 'ch-1', chapter_number: 2, title: 'The Red-Headed League' })
    );

    // Clear history bookmark
    fireEvent.click(screen.getByLabelText('Remove The Adventures of Sherlock Holmes from history'));
    await waitFor(() => {
      expect(removeHistorySpy).toHaveBeenCalledWith('nov-1');
      expect(screen.queryByText('The Adventures of Sherlock Holmes')).not.toBeInTheDocument();
    });

    // Edit Profile username
    fireEvent.click(screen.getByRole('button', { name: 'Edit Profile' }));
    const input = screen.getByLabelText(/Display Username/i);
    fireEvent.change(input, { target: { value: 'baker_street_reader' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

    await waitFor(() => {
      expect(auth.updateProfile).toHaveBeenCalledWith({ username: 'baker_street_reader', avatar_url: null });
      expect(screen.getByText('baker_street_reader')).toBeInTheDocument();
    });

    // Switch to Security & Logins tab -> shows linked Google, Change Password, and Passkeys
    fireEvent.click(screen.getByRole('tab', { name: 'Security & Logins' }));
    expect(screen.getByText('fan@gmail.com')).toBeInTheDocument();
    expect(screen.getByText('MacBook Touch ID')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Update Password' })).toBeInTheDocument();

    // Switch to Studio & Preferences tab -> shows authored novel and selects on click
    fireEvent.click(screen.getByRole('tab', { name: 'Studio & Preferences' }));
    const ownedBtn = screen.getByText('The Baker Street Notes');
    fireEvent.click(ownedBtn);
    expect(onSelectNovel).toHaveBeenCalledWith('nov-owned');
  });
});
