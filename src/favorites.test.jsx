// @ts-nocheck
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, waitFor, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "./ThemeContext";
import MUIThemeWrapper from "./MUIThemeProvider";
import App from './App';

// Mock matchMedia
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
  }),
});

// Mock Google Analytics and scroll
window.ga = () => {};
window.scrollTo = () => {};

// Mock Firebase
const mockCheckRefOnce = vi.fn();
const mockSetRefOnce = vi.fn(() => Promise.resolve());
const mockRemoveRefOnce = vi.fn(() => Promise.resolve());
let mockAuthStateCallback = null;

vi.mock('./firebase', () => ({
  auth: {
    currentUser: { uid: 'test-uid' },
    // App subscribes through the auth instance once Firebase has loaded.
    onAuthStateChanged: (callback) => {
      mockAuthStateCallback = callback;
      return () => { mockAuthStateCallback = null; };
    },
  },
  checkRefOnce: (...args) => mockCheckRefOnce(...args),
  setRefOnce: (...args) => mockSetRefOnce(...args),
  removeRefOnce: (...args) => mockRemoveRefOnce(...args),
}));

vi.mock('firebase/auth', () => ({
  onAuthStateChanged: vi.fn((auth, callback) => {
    mockAuthStateCallback = callback;
    return () => { mockAuthStateCallback = null; };
  }),
}));

// Mock fetch for bhajan index
global.fetch = vi.fn(() =>
  Promise.resolve({
    json: () => Promise.resolve([
      { n: 'Test Bhajan 1', l: ['vol1-1'], t: 'test' },
      { n: 'Test Bhajan 2', l: ['vol1-2'], t: 'devotional' },
    ]),
  })
);

const renderWithProviders = (component) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  });
  
  return render(
    <ThemeProvider>
      <MUIThemeWrapper>
        <QueryClientProvider client={queryClient}>
          <MemoryRouter>
            {component}
          </MemoryRouter>
        </QueryClientProvider>
      </MUIThemeWrapper>
    </ThemeProvider>
  );
};

describe('Favorites Sync', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    mockAuthStateCallback = null;
    window.fetchedBhajans = null;
  });

  afterEach(() => {
    localStorage.clear();
    window.fetchedBhajans = null;
  });

  it('should merge remote favorites on auth state change', async () => {
    // Setup remote favorites
    mockCheckRefOnce.mockResolvedValue({ 'Remote Song': 1 });
    
    // Set local favorites
    localStorage.setItem('favorites', JSON.stringify({ 'Local Song': 1 }));
    
    renderWithProviders(<App />);
    
    // Simulate user login
    await waitFor(() => expect(mockAuthStateCallback).toBeTruthy());
    if (mockAuthStateCallback) {
      mockAuthStateCallback({ uid: 'test-uid' });
    }
    
    await waitFor(() => {
      expect(mockCheckRefOnce).toHaveBeenCalledWith('favorites/test-uid');
    });
    
    // After merge, localStorage should have both
    await waitFor(() => {
      const favorites = JSON.parse(localStorage.getItem('favorites') || '{}');
      expect(favorites['Local Song']).toBe(1);
      expect(favorites['Remote Song']).toBe(1);
    });
  });

  it('should persist favorites to RTDB when adding', async () => {
    mockCheckRefOnce.mockResolvedValue({});
    
    renderWithProviders(<App />);
    
    // Simulate user login  
    await waitFor(() => expect(mockAuthStateCallback).toBeTruthy());
    if (mockAuthStateCallback) {
      mockAuthStateCallback({ uid: 'test-uid' });
    }
    
    // Wait for bhajans to load
    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalled();
    });
    
    // Note: Full add/remove testing requires rendering Search and clicking favorite buttons
    // This is more suitable for E2E tests
  });

  it('should handle null remote favorites gracefully', async () => {
    mockCheckRefOnce.mockResolvedValue(null);
    localStorage.setItem('favorites', JSON.stringify({ 'Local Song': 1 }));
    
    renderWithProviders(<App />);
    
    await waitFor(() => expect(mockAuthStateCallback).toBeTruthy());
    if (mockAuthStateCallback) {
      mockAuthStateCallback({ uid: 'test-uid' });
    }
    
    await waitFor(() => {
      expect(mockCheckRefOnce).toHaveBeenCalled();
    });
    
    // Should keep local favorites intact
    const favorites = JSON.parse(localStorage.getItem('favorites') || '{}');
    expect(favorites['Local Song']).toBe(1);
  });
});

describe('Favorites Sync with Auth Changes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    mockAuthStateCallback = null;
  });

  it('should sync favorites on every login event', async () => {
    mockCheckRefOnce.mockResolvedValue({ 'Song A': 1 });
    
    renderWithProviders(<App />);
    
    // First login
    await waitFor(() => expect(mockAuthStateCallback).toBeTruthy());
    if (mockAuthStateCallback) {
      mockAuthStateCallback({ uid: 'test-uid' });
    }
    
    // One read for favorites and one for the reader's prefs (musician mode, viewer settings).
    await waitFor(() => {
      expect(mockCheckRefOnce).toHaveBeenCalledTimes(2);
    });
    expect(mockCheckRefOnce).toHaveBeenCalledWith('favorites/test-uid');
    expect(mockCheckRefOnce).toHaveBeenCalledWith('prefs/test-uid');
    
    // Clear and simulate second login (e.g., after sign out and sign in)
    mockCheckRefOnce.mockClear();
    mockCheckRefOnce.mockResolvedValue({ 'Song B': 1 });
    
    await waitFor(() => expect(mockAuthStateCallback).toBeTruthy());
    if (mockAuthStateCallback) {
      mockAuthStateCallback({ uid: 'test-uid-2' });
    }
    
    await waitFor(() => {
      expect(mockCheckRefOnce).toHaveBeenCalledWith('favorites/test-uid-2');
    });
  });

  it('should not sync when user is null', async () => {
    mockCheckRefOnce.mockResolvedValue({});
    
    renderWithProviders(<App />);
    
    // Simulate signed out state
    await waitFor(() => expect(mockAuthStateCallback).toBeTruthy());
    if (mockAuthStateCallback) {
      mockAuthStateCallback(null);
    }
    
    // checkRefOnce should not be called for favorites when no user
    await waitFor(() => {
      // Give time for potential call
    }, { timeout: 100 });
    
    expect(mockCheckRefOnce).not.toHaveBeenCalledWith(expect.stringContaining('favorites/'));
  });
});

describe('Favorite buttons', () => {
  const sizes = {};
  beforeEach(() => {
    localStorage.clear();
    window.fetchedBhajans = null;
    mockCheckRefOnce.mockResolvedValue({});
    for (const prop of ['offsetWidth', 'offsetHeight']) {
      sizes[prop] = Object.getOwnPropertyDescriptor(HTMLElement.prototype, prop);
      Object.defineProperty(HTMLElement.prototype, prop, { configurable: true, get: () => 1000 });
    }
  });
  afterEach(() => {
    for (const prop of ['offsetWidth', 'offsetHeight']) {
      Object.defineProperty(HTMLElement.prototype, prop, sizes[prop]);
    }
  });

  it('are keyboard-reachable buttons', async () => {
    renderWithProviders(<App />);
    const likes = await screen.findAllByRole('button', { name: 'like' });
    expect(likes).toHaveLength(2);
    likes.forEach((button) => expect(button).not.toHaveAttribute('tabindex', '-1'));
  });

  describe('saving to the account', () => {
    let auth;
    const indexed = global.fetch.getMockImplementation();
    beforeEach(async () => {
      ({ auth } = await import('./firebase'));
      mockSetRefOnce.mockClear();
      mockRemoveRefOnce.mockClear();
    });
    afterEach(() => {
      auth.currentUser = { uid: 'test-uid' };
      global.fetch.mockImplementation(indexed);
    });

    it('sends songs favorited while signed out at the next sign-in, once', async () => {
      auth.currentUser = null;
      renderWithProviders(<App />);
      fireEvent.click((await screen.findAllByRole('button', { name: 'like' }))[0]);
      await screen.findByRole('button', { name: 'unlike' });
      await waitFor(() => expect(mockAuthStateCallback).toBeTruthy());
      expect(mockSetRefOnce).not.toHaveBeenCalled();

      auth.currentUser = { uid: 'test-uid' };
      mockAuthStateCallback(auth.currentUser);
      await waitFor(() => expect(mockSetRefOnce).toHaveBeenCalledWith('favorites/test-uid/Test Bhajan 1', '1'));

      await waitFor(() => expect(localStorage.unsavedFavorites).toBe('[]'));
      mockCheckRefOnce.mockClear();
      mockAuthStateCallback(auth.currentUser);
      await waitFor(() => expect(mockCheckRefOnce).toHaveBeenCalledWith('favorites/test-uid'));
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(mockSetRefOnce).toHaveBeenCalledTimes(1);
    });

    it('does not send a song that was unfavorited before signing in', async () => {
      auth.currentUser = null;
      renderWithProviders(<App />);
      fireEvent.click((await screen.findAllByRole('button', { name: 'like' }))[0]);
      fireEvent.click(await screen.findByRole('button', { name: 'unlike' }));
      await waitFor(() => expect(mockAuthStateCallback).toBeTruthy());

      auth.currentUser = { uid: 'test-uid' };
      mockCheckRefOnce.mockClear();
      mockAuthStateCallback(auth.currentUser);
      await waitFor(() => expect(mockCheckRefOnce).toHaveBeenCalledWith('favorites/test-uid'));
      expect(mockSetRefOnce).not.toHaveBeenCalled();
    });

    it('stores and reads back a song whose name has characters Firebase keys reject', async () => {
      const name = 'kanna... un ninaivil (tamil)';
      const key = 'favorites/test-uid/kanna%2E%2E%2E un ninaivil (tamil)';
      global.fetch.mockImplementation(() => Promise.resolve({ json: () => Promise.resolve([{ n: name, l: ['vol2-4'] }]) }));
      renderWithProviders(<App />);
      fireEvent.click(await screen.findByRole('button', { name: 'like' }));
      await waitFor(() => expect(mockSetRefOnce).toHaveBeenCalledWith(key, '1'));
      fireEvent.click(await screen.findByRole('button', { name: 'unlike' }));
      await waitFor(() => expect(mockRemoveRefOnce).toHaveBeenCalledWith(key));

      await waitFor(() => expect(mockAuthStateCallback).toBeTruthy());
      mockCheckRefOnce.mockResolvedValue({ 'kanna%2E%2E%2E un ninaivil (tamil)': '1' });
      mockAuthStateCallback(auth.currentUser);
      expect(await screen.findByRole('button', { name: 'unlike' })).toBeInTheDocument();
    });
  });
});
