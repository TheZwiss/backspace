import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import type { User } from '@backspace/shared';

// The popout reaches into the space store (origin routing), the API client and
// the federated-mutuals loader. None of that is under test here — stub it so the
// test exercises the card's own click and placement behaviour.
vi.mock('../../stores/spaceStore', () => ({
  useSpaceStore: Object.assign(
    (selector: (s: Record<string, unknown>) => unknown) =>
      selector({ upsertDmCopy: vi.fn(), findExistingDmForUser: vi.fn() }),
    { getState: () => ({ upsertDmCopy: vi.fn(), findExistingDmForUser: vi.fn() }) },
  ),
  getApiForOrigin: () => ({ uploads: { url: (k: string) => `/uploads/${k}` } }),
}));
// authStore imports voiceStore, which imports AudioManager and with it an
// AudioWorklet module jsdom cannot evaluate.
vi.mock('../../audio/AudioManager', () => ({
  AudioManager: { getInstance: vi.fn().mockReturnValue({ setOutputDevice: vi.fn(), setVolume: vi.fn() }) },
}));
// `api/client` and `crossStoreResolvers` import each other, so the resolver
// module can hold the unmocked client; route the page's own origin to the
// mocked one, as `getApiForOrigin('')` does in the app.
const pageApi = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('../../utils/crossStoreResolvers', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../utils/crossStoreResolvers')>();
  return {
    ...actual,
    getApiForOrigin: (origin: string) => (origin ? actual.getApiForOrigin(origin) : pageApi.client),
  };
});
// Keep the real HttpError class: describeError narrows on it when a request fails.
vi.mock('../../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/client')>()),
  api: { dm: { create: vi.fn() } },
}));
vi.mock('../../utils/mutuals', () => ({
  loadFederatedMutuals: vi.fn().mockResolvedValue({ mutualFriends: [], mutualSpaces: [] }),
}));
vi.mock('../../utils/userViewLookup', () => ({ useCanonicalUserView: (u: User) => u }));
// Which status the dot shows for the signed-in user has its own tests (useShownStatus).
vi.mock('../../hooks/useShownStatus', () => ({ useShownStatus: (_u: User, _origin: string, status: User['status']) => status }));

import { UserProfilePopout } from './UserProfilePopout';
import { useUIStore } from '../../stores/uiStore';
import { useAuthStore } from '../../stores/authStore';
import { api, HttpError } from '../../api/client';
pageApi.client = api;

const CARD_W = 340;
const CARD_H = 420;

function makeUser(): User {
  return {
    id: 'u-1', username: 'ada', displayName: 'Ada', avatar: null, banner: null,
    accentColor: null, avatarColor: null, bio: null, status: 'online',
    customStatus: null, isAdmin: false, createdAt: 0, homeInstance: null,
    homeUserId: null, replicatedInstances: [],
  };
}

function anchorAt(left: number, top: number, size = 40) {
  return { top, left, right: left + size, bottom: top + size, width: size, height: size };
}

function setViewport(width: number, height: number) {
  Object.defineProperty(window, 'innerWidth', { value: width, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: height, configurable: true });
}

function renderCard(anchor: ReturnType<typeof anchorAt>, placement?: 'left' | 'right') {
  return render(
    <MemoryRouter>
      <UserProfilePopout user={makeUser()} origin="" onClose={() => {}} anchor={anchor} placement={placement} />
    </MemoryRouter>,
  );
}

describe('UserProfilePopout', () => {
  beforeEach(() => {
    setViewport(1920, 1080);
    useUIStore.setState({
      isMobile: false,
      activeModal: null,
      modalData: {},
      userProfilePopout: { user: null, anchor: null, placement: 'right', member: null },
    });
    // jsdom has no layout: give every element the card's real measured size so
    // the popout can place itself off its own dimensions.
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      top: 0, left: 0, right: CARD_W, bottom: CARD_H, width: CARD_W, height: CARD_H,
      x: 0, y: 0, toJSON: () => ({}),
    } as DOMRect);
  });

  it('does not reopen itself when its own picture is clicked (issue #37)', async () => {
    const { container } = renderCard(anchorAt(300, 200));

    const avatar = container.querySelector('[data-avatar]')!;
    await userEvent.click(avatar);
    await userEvent.click(avatar);

    expect(useUIStore.getState().userProfilePopout.user).toBeNull();
  });

  it("escalates to the full profile when the card's picture is clicked", async () => {
    // The picture is the obvious thing to click for "show me more about this
    // person". Doing nothing there is a dead end — the only way forward would be
    // the View Full Profile link.
    let closed = false;
    const { container } = render(
      <MemoryRouter>
        <UserProfilePopout user={makeUser()} origin="" onClose={() => { closed = true; }} anchor={anchorAt(300, 200)} />
      </MemoryRouter>,
    );

    await userEvent.click(container.querySelector('[data-avatar]')!);

    expect(useUIStore.getState().activeModal).toBe('userProfile');
    expect(useUIStore.getState().modalData).toMatchObject({ userId: 'u-1' });
    expect(closed).toBe(true);
  });

  it('shows a display name that contains "@" in full, and splits only the username', () => {
    const user: User = { ...makeUser(), displayName: 'ada@work', username: 'ada' };
    const { container } = render(
      <MemoryRouter>
        <UserProfilePopout user={user} origin="" onClose={() => {}} anchor={anchorAt(300, 200)} />
      </MemoryRouter>,
    );
    expect(container.textContent).toContain('ada@work');
    expect(container.textContent).toContain('@ada');
  });

  it('tells the user why Send Message failed, and stays open', async () => {
    vi.mocked(api.dm.create).mockRejectedValueOnce(new HttpError(404, 'User not found', null, 'user_not_found'));
    const addToast = vi.fn();
    useUIStore.setState({ addToast });
    const onClose = vi.fn();
    render(
      <MemoryRouter>
        <UserProfilePopout user={makeUser()} origin="" onClose={onClose} anchor={anchorAt(300, 200)} />
      </MemoryRouter>,
    );

    await userEvent.click(screen.getByText('Send Message'));

    await waitFor(() => expect(addToast).toHaveBeenCalledWith('Could not open the conversation: No user with that name was found.', 'warning'));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("offers no Send Message on the user's own card (#325)", () => {
    useAuthStore.setState({ user: makeUser(), myRowIds: new Map() });
    try {
      render(
        <MemoryRouter>
          <UserProfilePopout user={makeUser()} origin="" onClose={() => {}} anchor={anchorAt(300, 200)} />
        </MemoryRouter>,
      );
      expect(screen.queryByText('Send Message')).toBeNull();
    } finally {
      useAuthStore.setState({ user: null });
    }
  });

  it("offers Send Message on the card of another instance's user whose id equals the user's", () => {
    useAuthStore.setState({ user: makeUser(), myRowIds: new Map() });
    try {
      render(
        <MemoryRouter>
          <UserProfilePopout user={makeUser()} origin="https://orbit.example" onClose={() => {}} anchor={anchorAt(300, 200)} />
        </MemoryRouter>,
      );
      expect(screen.getByText('Send Message')).toBeInTheDocument();
    } finally {
      useAuthStore.setState({ user: null });
    }
  });

  it('sits beside its anchor', () => {
    const { container } = renderCard(anchorAt(300, 200));

    const card = container.querySelector('[data-user-profile-popout]') as HTMLElement;
    expect(parseFloat(card.style.left)).toBe(340 + 8); // anchor.right + offset
    expect(parseFloat(card.style.top)).toBe(200); // top-aligned with its anchor
  });

  it('flips to the other side instead of running off the right edge', () => {
    setViewport(1000, 800);
    const { container } = renderCard(anchorAt(900, 100));

    const card = container.querySelector('[data-user-profile-popout]') as HTMLElement;
    const left = parseFloat(card.style.left);
    expect(left).toBeGreaterThanOrEqual(8);
    expect(left + CARD_W).toBeLessThanOrEqual(1000 - 8);
  });

  it('keeps a tall card on screen when anchored near the bottom', () => {
    setViewport(1280, 700);
    const { container } = renderCard(anchorAt(200, 660));

    const card = container.querySelector('[data-user-profile-popout]') as HTMLElement;
    const top = parseFloat(card.style.top);
    expect(top).toBeGreaterThanOrEqual(8);
    expect(top + CARD_H).toBeLessThanOrEqual(700 - 8);
  });

  it('renders emoji shortcodes in the bio and custom status as emoji (issue #252)', () => {
    const user: User = {
      ...makeUser(),
      customStatus: 'praying :pray:',
      bio: '-Catholic :flag_va: :orthodox_cross: and `:smile:`',
    };
    const { getByText } = render(
      <MemoryRouter>
        <UserProfilePopout user={user} origin="" onClose={() => {}} anchor={anchorAt(300, 200)} />
      </MemoryRouter>,
    );

    expect(getByText('praying 🙏')).toBeInTheDocument();
    // Inline code stays literal: the bio shows what was typed between the backticks.
    expect(getByText('-Catholic 🇻🇦 ☦️ and :smile:')).toBeInTheDocument();
  });

  describe('status picker', () => {
    const realUpdateProfile = useAuthStore.getState().updateProfile;

    function renderOwnCard(options: { statusPicker?: boolean; origin?: string } = {}) {
      return render(
        <MemoryRouter>
          <UserProfilePopout
            user={makeUser()}
            origin={options.origin ?? ''}
            onClose={() => {}}
            anchor={anchorAt(300, 200)}
            statusPicker={options.statusPicker}
          />
        </MemoryRouter>,
      );
    }

    beforeEach(() => {
      useAuthStore.setState({ user: makeUser(), trueHomeStatus: null, myRowIds: new Map() });
    });

    afterEach(() => {
      useAuthStore.setState({ user: null, updateProfile: realUpdateProfile });
    });

    it("is offered on the user's own card when asked for", () => {
      renderOwnCard({ statusPicker: true });
      expect(screen.getByRole('button', { name: 'Online' })).toHaveAttribute('aria-expanded', 'false');
    });

    it('is not offered when the card was not opened from the user area', () => {
      renderOwnCard();
      expect(screen.queryByRole('button', { name: 'Online' })).toBeNull();
    });

    it("is not offered on someone else's card", () => {
      // Same id, other instance: a different person (isMine).
      renderOwnCard({ statusPicker: true, origin: 'https://orbit.example' });
      expect(screen.queryByRole('button', { name: 'Online' })).toBeNull();
    });

    it('unfolds the three statuses with the current one checked', async () => {
      useAuthStore.setState({ user: { ...makeUser(), status: 'dnd' } });
      renderOwnCard({ statusPicker: true });

      await userEvent.click(screen.getByRole('button', { name: 'Do Not Disturb' }));

      const items = screen.getAllByRole('menuitemradio');
      expect(items.map((i) => i.textContent)).toEqual(['Online', 'Idle', 'Do Not Disturb']);
      expect(items.map((i) => i.getAttribute('aria-checked'))).toEqual(['false', 'false', 'true']);
    });

    it('sends the chosen status and folds the list', async () => {
      const updateProfile = vi.fn().mockResolvedValue(undefined);
      useAuthStore.setState({ updateProfile });
      renderOwnCard({ statusPicker: true });

      await userEvent.click(screen.getByRole('button', { name: 'Online' }));
      await userEvent.click(screen.getByRole('menuitemradio', { name: 'Idle' }));

      expect(updateProfile).toHaveBeenCalledWith({ status: 'idle' });
      await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    });

    it('sends nothing when the current status is picked again', async () => {
      const updateProfile = vi.fn().mockResolvedValue(undefined);
      useAuthStore.setState({ updateProfile });
      renderOwnCard({ statusPicker: true });

      await userEvent.click(screen.getByRole('button', { name: 'Online' }));
      await userEvent.click(screen.getByRole('menuitemradio', { name: 'Online' }));

      expect(updateProfile).not.toHaveBeenCalled();
      expect(screen.queryByRole('menu')).toBeNull();
    });

    it('tells the user why the change failed and keeps the list open', async () => {
      const addToast = vi.fn();
      useUIStore.setState({ addToast });
      useAuthStore.setState({
        updateProfile: vi.fn().mockRejectedValue(new Error('Your status is kept on nova.example. Connect to nova.example to change it.')),
      });
      renderOwnCard({ statusPicker: true });

      await userEvent.click(screen.getByRole('button', { name: 'Online' }));
      await userEvent.click(screen.getByRole('menuitemradio', { name: 'Do Not Disturb' }));

      await waitFor(() => expect(addToast).toHaveBeenCalledWith(
        'Could not change your status: Your status is kept on nova.example. Connect to nova.example to change it.',
        'warning',
      ));
      expect(screen.getByRole('menu')).toBeInTheDocument();
    });
  });
});
