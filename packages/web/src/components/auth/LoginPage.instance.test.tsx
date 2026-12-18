import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { setLanguage } from '../../i18n';
import { LoginPage } from './LoginPage';

const authState = {
  login: vi.fn(),
  isLoading: false,
};

vi.mock('../../stores/authStore', () => ({
  useAuthStore: (selector: (state: typeof authState) => unknown) => selector(authState),
}));

vi.mock('../../api/client', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../api/client')>();
  return {
    ...original,
    api: {
      instance: {
        // Pending on purpose: the instance line reads the page's own host,
        // not the info endpoint.
        info: vi.fn(() => new Promise(() => {})),
      },
    },
  };
});

function renderLogin() {
  return render(
    <MemoryRouter initialEntries={['/login']}>
      <LoginPage />
    </MemoryRouter>,
  );
}

describe('LoginPage current instance line', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await setLanguage('en');
  });

  afterEach(() => {
    delete window.backspace;
  });

  it('is absent in a browser', () => {
    renderLogin();
    expect(screen.queryByText(/Current instance:/)).not.toBeInTheDocument();
  });

  it('shows the host in the desktop app and opens the picker without clearing the saved URL', async () => {
    const recoveryAction = vi.fn();
    const clearInstanceUrl = vi.fn();
    window.backspace = { recoveryAction, clearInstanceUrl } as unknown as BackspaceElectronAPI;
    const user = userEvent.setup();

    renderLogin();

    expect(screen.getByText(/Current instance:/)).toBeInTheDocument();
    const button = screen.getByRole('button', { name: window.location.host });
    expect(button).toHaveAttribute('title', 'Change instance');

    await user.click(button);
    expect(recoveryAction).toHaveBeenCalledWith('change-instance');
    expect(clearInstanceUrl).not.toHaveBeenCalled();
    expect(authState.login).not.toHaveBeenCalled();
  });
});
