import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { AppRoot } from '../AppRoot';
import { TEAM_MEMBERS } from '../data/teamMembers';

describe('Team Directory & Individual Member Profile Pages', () => {
  beforeEach(() => {
    window.scrollTo = vi.fn();
  });

  it.each(TEAM_MEMBERS)('renders full profile page for /team/$slug without hierarchy labels', (member) => {
    window.history.pushState(null, '', `/team/${member.slug}`);
    render(<AppRoot />);

    expect(screen.getByRole('heading', { level: 1, name: member.name })).toBeInTheDocument();
    expect(screen.getByText(/Working on Releascope/i)).toBeInTheDocument();
    expect(screen.getByText(/Part of the four-member Build Bros team developing Releascope for Winter Hacks 2026\./i)).toBeInTheDocument();

    if (member.links.github) {
      const githubLink = screen.getByRole('link', { name: 'GitHub' });
      expect(githubLink).toHaveAttribute('href', member.links.github);
    } else {
      expect(screen.queryByRole('link', { name: 'GitHub' })).not.toBeInTheDocument();
    }

    if (member.links.linkedin) {
      const linkedinLink = screen.getByRole('link', { name: 'LinkedIn' });
      expect(linkedinLink).toHaveAttribute('href', member.links.linkedin);
    } else {
      expect(screen.queryByRole('link', { name: 'LinkedIn' })).not.toBeInTheDocument();
    }

    if (member.links.portfolio) {
      expect(screen.getByRole('link', { name: 'Portfolio' })).toHaveAttribute('href', member.links.portfolio);
    } else {
      expect(screen.queryByRole('link', { name: 'Portfolio' })).not.toBeInTheDocument();
    }

    const mainText = screen.getByRole('main').textContent || '';
    expect(mainText).not.toMatch(/\b(team leader|captain|lead developer)\b/i);
  });

  it('navigates from LandingTeam card to individual profile and supports Previous/Next navigation', () => {
    window.history.pushState(null, '', '/');
    render(<AppRoot />);

    const rishvinCard = screen.getByRole('link', { name: /View profile for Rishvin Reddy/i });
    fireEvent.click(rishvinCard);
    expect(window.location.pathname).toBe('/team/rishvin-reddy');
    expect(screen.getByRole('heading', { level: 1, name: 'Rishvin Reddy' })).toBeInTheDocument();

    const nextLink = screen.getByRole('link', { name: /Next: Navari Yashwanth Reddy/i });
    fireEvent.click(nextLink);
    expect(window.location.pathname).toBe('/team/navari-yashwanth-reddy');
    expect(screen.getByRole('heading', { level: 1, name: 'Navari Yashwanth Reddy' })).toBeInTheDocument();
  });

  it('renders 404 NotFoundView for unknown /team/:slug', () => {
    window.history.pushState(null, '', '/team/unknown-person');
    render(<AppRoot />);
    expect(screen.getByText(/404/i)).toBeInTheDocument();
  });
});
