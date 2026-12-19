import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MemberWithUser, Space, User } from '@backspace/shared';

vi.mock('../../audio/AudioManager', () => ({ AudioManager: { getInstance: () => ({ setOutputDevice: vi.fn(), setVolume: vi.fn() }) } }));
vi.mock('../../hooks/useWebSocket', () => ({ wsSend: vi.fn(), wsSendAll: vi.fn() }));

const membersCall = vi.fn();
const requestedOrigins: string[] = [];
vi.mock('../../utils/crossStoreResolvers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/crossStoreResolvers')>()),
  getApiForOrigin: (origin: string) => {
    requestedOrigins.push(origin);
    return {
      spaces: { members: (...args: unknown[]) => membersCall(...args) },
      uploads: { url: (name: string) => `${origin}/u/${name}` },
    };
  },
}));

import { useSpaceStore } from '../../stores/spaceStore';
import { useVoiceStore } from '../../stores/voiceStore';
import { useUIStore } from '../../stores/uiStore';
import { useChatStore } from '../../stores/chatStore';
import { useUnreadCountStore } from '../../stores/unreadCountStore';
import { useSpaceVoiceRosterStore } from '../../stores/spaceVoiceRosterStore';
import { SpaceHoverCard } from './SpaceHoverCard';
import { FolderVoiceIndicator, SpaceVoiceIndicator } from './SpaceVoiceIndicator';
import type { TaggedSpace } from '../../stores/spaceStore';

const REMOTE = 'https://remote.example';

function user(id: string, displayName: string): User {
  return {
    id,
    username: displayName.toLowerCase(),
    displayName,
    avatar: null,
    banner: null,
    accentColor: null,
    avatarColor: null,
    bio: null,
    status: 'online',
    customStatus: null,
    isAdmin: false,
    createdAt: 1,
    homeInstance: null,
    homeUserId: null,
    replicatedInstances: [],
  };
}

const NAMES = ['Ada', 'Bob', 'Cleo', 'Dan', 'Eve', 'Finn', 'Gus'];

function members(spaceId: string): MemberWithUser[] {
  return NAMES.map((name, i) => ({
    spaceId,
    userId: `u${i}`,
    nickname: null,
    joinedAt: 1,
    user: user(`u${i}`, name),
    roles: [],
  } as MemberWithUser));
}

function setVoice(entries: Array<[string, string[]]>): void {
  useVoiceStore.setState({ voiceUsers: new Map(entries) });
}

function renderCard(props: { spaceId?: string; origin?: string; voiceOnly?: boolean } = {}) {
  return render(
    <SpaceHoverCard spaceId={props.spaceId ?? 's1'} origin={props.origin ?? ''} title="Lounge" voiceOnly={props.voiceOnly}>
      <button type="button">icon</button>
    </SpaceHoverCard>,
  );
}

/** Hover the icon and let the show delay and the member fetch run. */
async function hover(): Promise<void> {
  fireEvent.mouseEnter(screen.getByText('icon').parentElement!);
  await act(async () => {
    vi.advanceTimersByTime(300);
  });
  await act(async () => {
    await Promise.resolve();
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  membersCall.mockReset();
  membersCall.mockResolvedValue(members('s1'));
  requestedOrigins.length = 0;
  useSpaceVoiceRosterStore.getState().reset();
  useUIStore.setState({ isMobile: false });
  useUnreadCountStore.getState().reset();
  useChatStore.setState({ unreadChannels: new Set() });
  useSpaceStore.setState({
    spaces: [{ id: 's1', _instanceOrigin: '' } as unknown as Space as TaggedSpace],
    currentSpaceId: null,
    members: [],
    userViews: new Map(),
    channelToSpaceMap: new Map([['v1', 's1'], ['v2', 's1'], ['t1', 's1']]),
    channelOriginMap: new Map([['v1', ''], ['v2', ''], ['t1', '']]),
  });
  setVoice([]);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('SpaceHoverCard', () => {
  it('is the plain name tooltip while nobody is in voice', async () => {
    renderCard();
    await hover();
    expect(screen.getByRole('tooltip')).toHaveTextContent('Lounge');
    expect(screen.queryByTestId('space-voice-card')).toBeNull();
    expect(membersCall).not.toHaveBeenCalled();
  });

  it('lists the first five people in voice and counts the rest', async () => {
    setVoice([['v1', ['u0', 'u1', 'u2', 'u3']], ['v2', ['u4', 'u5', 'u6']]]);
    renderCard();
    await hover();

    const card = screen.getByTestId('space-voice-card');
    expect(card).toHaveTextContent('Lounge');
    expect(card).toHaveTextContent('In Voice — 7');
    for (const name of NAMES.slice(0, 5)) expect(screen.getByText(name)).toBeInTheDocument();
    expect(screen.queryByText('Finn')).toBeNull();
    expect(screen.getByTestId('space-voice-overflow')).toHaveTextContent('+2');
    expect(screen.getByText('2 more people in voice')).toBeInTheDocument();
    expect(membersCall).toHaveBeenCalledTimes(1);
    expect(membersCall).toHaveBeenCalledWith('s1');
  });

  it('shows no overflow disc when everyone fits', async () => {
    setVoice([['v1', ['u0', 'u1']]]);
    renderCard();
    await hover();
    expect(screen.getByTestId('space-voice-card')).toHaveTextContent('In Voice — 2');
    expect(screen.queryByTestId('space-voice-overflow')).toBeNull();
  });

  it('shows placeholders until the member list arrives', async () => {
    let resolveFetch: (rows: MemberWithUser[]) => void = () => {};
    membersCall.mockReturnValue(new Promise<MemberWithUser[]>((resolve) => { resolveFetch = resolve; }));
    setVoice([['v1', ['u0', 'u1']]]);
    renderCard();
    await hover();
    expect(screen.getAllByTestId('space-voice-placeholder')).toHaveLength(2);

    await act(async () => {
      resolveFetch(members('s1'));
      await Promise.resolve();
    });
    expect(screen.queryByTestId('space-voice-placeholder')).toBeNull();
    expect(screen.getByText('Ada')).toBeInTheDocument();
  });

  it('names the people of the open space from its loaded roster, without a fetch', async () => {
    useSpaceStore.setState({ currentSpaceId: 's1', members: members('s1') });
    setVoice([['v1', ['u2']]]);
    renderCard();
    await hover();
    expect(screen.getByText('Cleo')).toBeInTheDocument();
    expect(membersCall).not.toHaveBeenCalled();
  });

  it('asks a remote space\'s own instance', async () => {
    useSpaceStore.setState({
      spaces: [{ id: 's1', _instanceOrigin: REMOTE } as unknown as Space as TaggedSpace],
      channelOriginMap: new Map([['v1', REMOTE]]),
    });
    setVoice([['v1', ['u0']]]);
    renderCard({ origin: REMOTE });
    await hover();
    expect(requestedOrigins).toContain(REMOTE);
    expect(screen.getByText('Ada')).toBeInTheDocument();
  });

  it('stays open while the pointer moves from the icon into the card', async () => {
    setVoice([['v1', ['u0']]]);
    renderCard();
    await hover();

    fireEvent.mouseLeave(screen.getByText('icon').parentElement!);
    fireEvent.mouseEnter(screen.getByTestId('space-voice-card'));
    await act(async () => {
      vi.advanceTimersByTime(500);
    });
    expect(screen.getByTestId('space-voice-card')).toBeInTheDocument();

    fireEvent.mouseLeave(screen.getByTestId('space-voice-card'));
    await act(async () => {
      vi.advanceTimersByTime(200);
    });
    expect(screen.queryByTestId('space-voice-card')).toBeNull();
  });

  it('closes on Escape', async () => {
    setVoice([['v1', ['u0']]]);
    renderCard();
    await hover();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('space-voice-card')).toBeNull();
  });

  it('opens nothing for a voice-only anchor while nobody is in voice', async () => {
    renderCard({ voiceOnly: true });
    await hover();
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('opens nothing on a touch layout', async () => {
    useUIStore.setState({ isMobile: true });
    setVoice([['v1', ['u0']]]);
    renderCard();
    fireEvent.mouseEnter(screen.getByText('icon'));
    await act(async () => {
      vi.advanceTimersByTime(300);
    });
    expect(screen.queryByTestId('space-voice-card')).toBeNull();
  });
});

describe('SpaceVoiceIndicator', () => {
  it('marks a space with someone in voice', () => {
    setVoice([['v1', ['u0']]]);
    render(<SpaceVoiceIndicator spaceId="s1" origin="" />);
    expect(screen.getByTestId('space-voice-indicator')).toHaveTextContent('People are in voice');
  });

  it('shows nothing when the voice channels are empty or belong to another instance', () => {
    setVoice([['v1', []]]);
    const { container, rerender } = render(<SpaceVoiceIndicator spaceId="s1" origin="" />);
    expect(container).toBeEmptyDOMElement();
    setVoice([['v1', ['u0']]]);
    rerender(<SpaceVoiceIndicator spaceId="s1" origin={REMOTE} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('gives the corner to the unread count badge', () => {
    setVoice([['v1', ['u0']]]);
    useUnreadCountStore.getState().hydrate('', { t1: 3 });
    useChatStore.setState({ unreadChannels: new Set(['t1']) });
    const { container } = render(<SpaceVoiceIndicator spaceId="s1" origin="" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('marks a folder when one of its spaces has someone in voice', () => {
    const spaces = [
      { id: 's0', _instanceOrigin: '' } as unknown as Space as TaggedSpace,
      { id: 's1', _instanceOrigin: '' } as unknown as Space as TaggedSpace,
    ];
    const { container, rerender } = render(<FolderVoiceIndicator spaces={spaces} />);
    expect(container).toBeEmptyDOMElement();
    setVoice([['v2', ['u0']]]);
    rerender(<FolderVoiceIndicator spaces={spaces} />);
    expect(screen.getByTestId('space-voice-indicator')).toHaveTextContent('People are in voice in this folder');
  });
});
