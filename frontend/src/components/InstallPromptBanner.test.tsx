import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { InstallPromptBanner } from './InstallPromptBanner';

describe('InstallPromptBanner', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('renders when beforeinstallprompt fires and can be dismissed', () => {
    render(<InstallPromptBanner />);
    const evt = new Event('beforeinstallprompt');
    Object.assign(evt, {
      prompt: async () => undefined,
      userChoice: Promise.resolve({ outcome: 'dismissed' }),
    });
    act(() => {
      window.dispatchEvent(evt);
    });

    expect(screen.getByText(/Install TanDem for offline access/i)).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Dismiss install prompt'));
    expect(screen.queryByText(/Install TanDem for offline access/i)).not.toBeInTheDocument();
  });
});
