import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { api, ApiError } from '@/services/api';
import { AuthProvider } from '@/context/AuthContext';
import NovelCatalog from '@/components/catalog/NovelCatalog';
import NovelDetails from '@/components/catalog/NovelDetails';

const MOCK_NOVELS = [
  {
    id: 'n-1',
    title: "Harry Potter and the Philosopher's Stone",
    synopsis: 'A young wizard discovers his magical heritage.',
    channel: 'verified',
    status: 'published',
    global_tone: 'British Fantasy',
    author_username: 'jk_rowling',
    narrator_name: 'British Narrator',
    narrator_voice_id: 'en-GB-RyanNeural',
    chapter_count: 2,
  },
  {
    id: 'n-2',
    title: 'The Adventures of Sherlock Holmes',
    synopsis: 'Classic detective mysteries in Victorian London.',
    channel: 'community',
    status: 'draft',
    global_tone: 'Victorian Mystery',
    author_username: 'arthur_conan_doyle',
    narrator_name: 'Dr. John Watson',
    narrator_voice_id: 'en-GB-ArthurNeural',
    chapter_count: 1,
  },
];

const MOCK_DETAIL = {
  novel: {
    id: 'n-1',
    title: "Harry Potter and the Philosopher's Stone",
    synopsis: 'A young wizard discovers his magical heritage.',
    channel: 'verified',
    status: 'published',
    global_tone: 'British Fantasy',
    author_username: 'jk_rowling',
    narrator_name: 'British Narrator',
    narrator_voice_id: 'en-GB-RyanNeural',
  },
  characters: [
    {
      id: 'c-1',
      canonical_name: 'Harry Potter',
      gender: 'male',
      age_band: 'young',
      sample_quote: 'I will be in my bedroom, making no noise and pretending I do not exist.',
      voice_id: 'en-GB-ThomasNeural',
      is_narrator: false,
    },
    {
      id: 'c-2',
      canonical_name: 'Narrator',
      gender: 'male',
      age_band: 'adult',
      voice_id: 'en-GB-RyanNeural',
      is_narrator: true,
    },
  ],
  chapters: [
    {
      id: 'ch-1',
      novel_id: 'n-1',
      chapter_number: 1,
      title: 'The Boy Who Lived',
      status: 'completed',
      total_duration_ms: 185000,
    },
  ],
};

describe('Milestone 2 — Novel Catalog & Details', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('NovelCatalog', () => {
    it('fetches novels with channel filter and renders cards with narrator info', async () => {
      const listSpy = vi.spyOn(api.novels, 'list').mockResolvedValue({ novels: MOCK_NOVELS });
      const handleSelect = vi.fn();

      render(
        <AuthProvider>
          <NovelCatalog onSelectNovel={handleSelect} />
        </AuthProvider>
      );

      // Verified channel requested initially
      await waitFor(() => {
        expect(listSpy).toHaveBeenCalledWith('verified');
        expect(screen.getAllByText("Harry Potter and the Philosopher's Stone")[0]).toBeInTheDocument();
        expect(screen.getAllByText(/By jk_rowling/i)[0]).toBeInTheDocument();
      });

      // Switch to Community channel tab
      fireEvent.click(screen.getByText(/Community Novels/i));
      await waitFor(() => {
        expect(listSpy).toHaveBeenCalledWith('community');
      });

      // Clicking a card invokes onSelectNovel
      fireEvent.click(screen.getAllByText("Harry Potter and the Philosopher's Stone")[0]);
      expect(handleSelect).toHaveBeenCalledWith('n-1');
    });

    it('filters novels dynamically using the search query', async () => {
      vi.spyOn(api.novels, 'list').mockResolvedValue({ novels: MOCK_NOVELS });

      render(
        <AuthProvider>
          <NovelCatalog onSelectNovel={vi.fn()} />
        </AuthProvider>
      );

      await waitFor(() => {
        expect(screen.getAllByText("Harry Potter and the Philosopher's Stone")[0]).toBeInTheDocument();
        expect(screen.getAllByText('The Adventures of Sherlock Holmes')[0]).toBeInTheDocument();
      });

      // Search for "sherlock"
      const searchInput = screen.getByPlaceholderText(/Search by title, author, or narrator/i);
      fireEvent.change(searchInput, { target: { value: 'Sherlock' } });

      expect(screen.getByText('The Adventures of Sherlock Holmes')).toBeInTheDocument();
      expect(screen.queryByText("Harry Potter and the Philosopher's Stone")).not.toBeInTheDocument();
    });

    it('displays error message and allows retry on failure', async () => {
      const listSpy = vi.spyOn(api.novels, 'list')
        .mockRejectedValueOnce(new ApiError('Database connection error', 500))
        .mockResolvedValueOnce({ novels: MOCK_NOVELS });

      render(
        <AuthProvider>
          <NovelCatalog onSelectNovel={vi.fn()} />
        </AuthProvider>
      );

      await waitFor(() => {
        expect(screen.getByText('Database connection error')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByText('Retry'));

      await waitFor(() => {
        expect(screen.getAllByText("Harry Potter and the Philosopher's Stone")[0]).toBeInTheDocument();
      });
    });

    it('renders Netflix-style billboard indicators and transitions slides', async () => {
      vi.spyOn(api.novels, 'list').mockResolvedValue({ novels: MOCK_NOVELS });

      render(
        <AuthProvider>
          <NovelCatalog onSelectNovel={vi.fn()} />
        </AuthProvider>
      );

      await waitFor(() => {
        expect(screen.getByLabelText(/Featured Novel Billboard/i)).toBeInTheDocument();
      });

      // Jump to slide 2
      const slide2Button = screen.getByLabelText(/Jump to slide 2/i);
      expect(slide2Button).toBeInTheDocument();
      fireEvent.click(slide2Button);

      // Now Sherlock Holmes is spotlighted in the billboard
      const billboard = screen.getByLabelText(/Featured Novel Billboard/i);
      expect(billboard).toHaveTextContent('The Adventures of Sherlock Holmes');

      // Hovering specifically on the book pauses the billboard
      const bookStage = screen.getByTestId('featured-book-stage');
      fireEvent.mouseEnter(bookStage);
      expect(screen.getByText('Paused')).toBeInTheDocument();

      fireEvent.mouseLeave(bookStage);
      expect(screen.queryByText('Paused')).not.toBeInTheDocument();
    });

    it('renders personal Archive filtered to user-added, saved (+ ADD TO ARCHIVE), and listening novels', async () => {
      const ARCHIVE_MOCKS = [
        ...MOCK_NOVELS,
        {
          id: 'n-uploaded',
          title: 'My Uploaded Novel',
          synopsis: 'Created by this user.',
          channel: 'community',
          status: 'published',
          global_tone: 'Mystery',
          added_by: 'user-owner',
          author_username: 'my_reader',
          chapter_count: 2,
        },
        {
          id: 'n-unrelated',
          title: 'Unrelated Volume',
          synopsis: 'Not added or listened to.',
          channel: 'verified',
          status: 'published',
          global_tone: 'Drama',
          author_username: 'someone_else',
          added_by: 'other-user',
          chapter_count: 10,
        },
      ];
      vi.spyOn(api.auth, 'me').mockResolvedValue({
        user: { id: 'user-owner', username: 'my_reader', role: 'reader' },
      });
      vi.spyOn(api.playback, 'history').mockResolvedValue({
        history: [{ novel_id: 'n-2' }],
      });
      localStorage.setItem('synctone_archive_n-1', 'true');

      const listSpy = vi.spyOn(api.novels, 'list').mockResolvedValue({ novels: ARCHIVE_MOCKS });

      render(
        <AuthProvider>
          <NovelCatalog mode="archive" initialChannel="all" onSelectNovel={vi.fn()} />
        </AuthProvider>
      );

      try {
        await waitFor(() => {
          expect(listSpy).toHaveBeenCalledWith(undefined);
          expect(screen.getByTestId('archive-directory-header')).toBeInTheDocument();
          expect(screen.getByText('3 VOLUMES')).toBeInTheDocument();
        });

        expect(screen.getByText(/Archive & Repertory Index/i)).toBeInTheDocument();
        expect(screen.getByText('5 CHAPTERS')).toBeInTheDocument();
        expect(screen.getAllByText('My Uploaded Novel')[0]).toBeInTheDocument();
        expect(screen.queryByTestId('featured-novel-billboard')).not.toBeInTheDocument();
        expect(screen.queryByText(/Top 10 Today in Audiobooks/i)).not.toBeInTheDocument();
        expect(screen.queryByText('Unrelated Volume')).not.toBeInTheDocument();

        // Default sort in archive mode is alphabetical Title A-Z
        const sortSelect = screen.getByLabelText('Sort novels');
        expect(sortSelect.value).toBe('title_asc');

        const cardsBefore = screen.getAllByRole('heading', { level: 4 }).map((h) => h.textContent);
        expect(cardsBefore[0]).toContain("Harry Potter");

        // Re-sorting by Most Chapters reverses order since n-1 has 2 chapters and n-2 has 1
        fireEvent.change(sortSelect, { target: { value: 'chapters_desc' } });
        expect(sortSelect.value).toBe('chapters_desc');
      } finally {
        localStorage.removeItem('synctone_archive_n-1');
      }
    });
  });

  describe('NovelDetails', () => {
    it('renders novel header, chapter directory, and character cast portfolio', async () => {
      vi.spyOn(api.novels, 'get').mockResolvedValue(MOCK_DETAIL);
      const handleBack = vi.fn();
      const handleSelectChapter = vi.fn();

      render(
        <AuthProvider>
          <NovelDetails
            novelId="n-1"
            onBack={handleBack}
            onSelectChapter={handleSelectChapter}
          />
        </AuthProvider>
      );

      await waitFor(() => {
        expect(screen.getAllByText("Harry Potter and the Philosopher's Stone")[0]).toBeInTheDocument();
        expect(screen.getByText('The Boy Who Lived')).toBeInTheDocument();
        expect(screen.getByText(/3:05/)).toBeInTheDocument(); // 185000ms = 3m 5s
      });

      // Select chapter invokes callback
      fireEvent.click(screen.getByText(/Read & Listen/i));
      expect(handleSelectChapter).toHaveBeenCalledWith(MOCK_DETAIL.novel, MOCK_DETAIL.chapters[0]);

      // Switch to Character Cast tab
      fireEvent.click(screen.getByText(/Character Cast/i));
      expect(screen.getByText('Harry Potter')).toBeInTheDocument();
      expect(screen.getByText('en-GB-ThomasNeural')).toBeInTheDocument();

      // Toggle + ADD TO ARCHIVE -> ✓ IN ARCHIVE
      const archiveBtn = screen.getByRole('button', { name: 'Add to Archive' });
      expect(archiveBtn).toHaveTextContent('+ ADD TO ARCHIVE');
      fireEvent.click(archiveBtn);
      expect(screen.getByRole('button', { name: 'In Archive' })).toHaveTextContent('✓ IN ARCHIVE');
      expect(localStorage.getItem('synctone_archive_n-1')).toBe('true');
      localStorage.removeItem('synctone_archive_n-1');

      // Back button
      fireEvent.click(screen.getByText(/Back to Library/i));
      expect(handleBack).toHaveBeenCalled();
    });

    it('removes both archive bookmark and listening history when toggling off In Archive or clicking CLEAR HISTORY', async () => {
      vi.spyOn(api.auth, 'me').mockResolvedValue({
        user: { id: 'user-owner', username: 'my_reader', role: 'reader' },
      });
      vi.spyOn(api.novels, 'get').mockResolvedValue(MOCK_DETAIL);
      vi.spyOn(api.playback, 'history').mockResolvedValue({ history: [{ novel_id: 'n-1' }] });
      const removeHistorySpy = vi
        .spyOn(api.playback, 'removeHistory')
        .mockResolvedValue({ ok: true, deleted: true });

      localStorage.setItem('synctone_archive_n-1', 'true');
      localStorage.setItem('synctone_listening_n-1', JSON.stringify({ novelId: 'n-1' }));
      localStorage.setItem('synctone_last_listening', JSON.stringify({ novelId: 'n-1' }));

      const { unmount } = render(
        <AuthProvider>
          <NovelDetails novelId="n-1" onBack={vi.fn()} onSelectChapter={vi.fn()} />
        </AuthProvider>
      );

      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'In Archive' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Remove from Listening History' })).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole('button', { name: 'In Archive' }));

      await waitFor(() => {
        expect(removeHistorySpy).toHaveBeenCalledWith('n-1');
      });
      expect(localStorage.getItem('synctone_archive_n-1')).toBeNull();
      expect(localStorage.getItem('synctone_listening_n-1')).toBeNull();
      expect(localStorage.getItem('synctone_last_listening')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Remove from Listening History' })).not.toBeInTheDocument();

      unmount();

      // Re-seed listening history only (without archive bookmark) and test dedicated CLEAR HISTORY button
      localStorage.setItem('synctone_listening_n-1', JSON.stringify({ novelId: 'n-1' }));
      removeHistorySpy.mockClear();

      render(
        <AuthProvider>
          <NovelDetails novelId="n-1" onBack={vi.fn()} onSelectChapter={vi.fn()} />
        </AuthProvider>
      );

      const clearBtn = await screen.findByRole('button', { name: 'Remove from Listening History' });
      fireEvent.click(clearBtn);

      await waitFor(() => {
        expect(removeHistorySpy).toHaveBeenCalledWith('n-1');
      });
      expect(localStorage.getItem('synctone_listening_n-1')).toBeNull();
    });

    it('removes a saved or listened novel from Archive and history directly from Archive cards', async () => {
      vi.spyOn(api.auth, 'me').mockResolvedValue({
        user: { id: 'user-owner', username: 'my_reader', role: 'reader' },
      });
      vi.spyOn(api.novels, 'list').mockResolvedValue({ novels: [MOCK_NOVELS[0]] });
      vi.spyOn(api.playback, 'history').mockResolvedValue({ history: [{ novel_id: 'n-1' }] });
      const removeHistorySpy = vi
        .spyOn(api.playback, 'removeHistory')
        .mockResolvedValue({ ok: true, deleted: true });

      localStorage.setItem('synctone_archive_n-1', 'true');
      localStorage.setItem('synctone_listening_n-1', JSON.stringify({ novelId: 'n-1' }));

      render(
        <AuthProvider>
          <NovelCatalog mode="archive" initialChannel="all" onSelectNovel={vi.fn()} />
        </AuthProvider>
      );

      const removeBtn = await screen.findByRole('button', {
        name: "Remove Harry Potter and the Philosopher's Stone from archive and history",
      });
      fireEvent.click(removeBtn);

      await waitFor(() => {
        expect(removeHistorySpy).toHaveBeenCalledWith('n-1');
        expect(screen.getByText(/Your archive is empty/i)).toBeInTheDocument();
      });
      expect(localStorage.getItem('synctone_archive_n-1')).toBeNull();
      expect(localStorage.getItem('synctone_listening_n-1')).toBeNull();
    });
  });

  it('clears cached sessionStorage novel lists and forces fresh fetch after api.novels.create', async () => {
    sessionStorage.setItem('synctone_cached_novels_all', JSON.stringify(MOCK_NOVELS));
    sessionStorage.setItem('synctone_cached_novels_community', JSON.stringify([MOCK_NOVELS[1]]));

    const fetchSpy = vi
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce({
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ novel: { id: 'n-3', title: 'Fresh Novel', channel: 'community' } }),
      })
      .mockResolvedValueOnce({
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ novels: MOCK_NOVELS }),
      });

    await api.novels.create({ title: 'Fresh Novel', channel: 'community' });

    expect(sessionStorage.getItem('synctone_cached_novels_all')).toBeNull();
    expect(sessionStorage.getItem('synctone_cached_novels_community')).toBeNull();

    await api.novels.list();
    expect(fetchSpy).toHaveBeenLastCalledWith(
      '/api/novels?fresh=1',
      expect.objectContaining({
        cache: 'no-store',
        credentials: 'include',
      })
    );
  });
});
