import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ProfileModal } from './ProfileModal';

describe('ProfileModal', () => {
  it('switches data-theme on documentElement when selecting Masculine or Feminine look', () => {
    render(
      <ProfileModal
        user={{
          id: 'u1',
          email: 'amaka@example.com',
          display_name: 'Amaka',
          active_space_id: 's1',
          gender_theme: 'neutral',
        }}
        currency="NGN"
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByText('Feminine'));
    expect(document.documentElement.getAttribute('data-theme')).toBe('feminine');

    fireEvent.click(screen.getByText('Masculine'));
    expect(document.documentElement.getAttribute('data-theme')).toBe('masculine');
  });
});
