import { bannerPlace } from './banner-place';

const id = '0199c000-0000-7000-8000-000000000001';
const other = '0199c000-0000-7000-8000-000000000002';
const phone = { breakpoint: 'phone', width: 390, reading: false, listHidden: false } as const;
const desktop = { breakpoint: 'desktop', width: 1440, reading: false, listHidden: false } as const;

describe('where the person is, for a banner (D-508)', () => {
  it('knows the chat, the thread or the room that is open', () => {
    expect(bannerPlace(`/conversations/${id}`, phone)).toEqual({ open: id, list: false, reading: false });
    expect(bannerPlace(`/threads/${id}`, phone)).toEqual({ open: id, list: false, reading: false });
    for (const path of [`/rooms/${id}`, `/rooms/${id}/t/${other}`, `/rooms/${id}/feed`])
      expect(bannerPlace(path, phone)).toEqual({ open: id, list: false, reading: false });
  });

  it('knows an address in capitals for the chat it is', () => {
    expect(bannerPlace(`/conversations/${id.toUpperCase()}`, phone).open).toBe(id);
  });

  it('does not count a thread as open while something is read over it', () => {
    const over = { ...phone, reading: true };
    expect(bannerPlace(`/threads/${id}/read/${other}`, over)).toEqual({ open: undefined, list: false, reading: true });
    expect(bannerPlace(`/threads/${id}/snippet/${other}`, phone).open).toBeUndefined();
  });

  it('knows Talk’s own list', () => {
    expect(bannerPlace('/conversations', phone)).toEqual({ open: undefined, list: true, reading: false });
  });

  it('knows that the list stands beside a chat on a desktop, and beside a thread where there is room', () => {
    expect(bannerPlace(`/conversations/${id}`, desktop)).toEqual({ open: id, list: true, reading: false });
    expect(bannerPlace('/conversations/new', desktop).list).toBe(true);
    expect(bannerPlace(`/threads/${id}`, desktop).list).toBe(true);
    expect(bannerPlace(`/threads/${id}`, { ...desktop, width: 1100 }).list).toBe(false);
    expect(bannerPlace(`/threads/${id}/read/${other}`, desktop).list).toBe(false);
    expect(bannerPlace(`/rooms/${id}`, desktop).list).toBe(false);
  });

  it('knows that the person put the list beside a chat away, so it tells them nothing (#1055)', () => {
    const away = { ...desktop, listHidden: true };
    expect(bannerPlace(`/conversations/${id}`, away).list).toBe(false);
    expect(bannerPlace('/conversations/new', away).list).toBe(false);
    expect(bannerPlace(`/threads/${id}`, away).list).toBe(false);
    // Talk's own page always has it.
    expect(bannerPlace('/conversations', away).list).toBe(true);
  });

  it('is nowhere special on every other page', () => {
    for (const path of [
      '/',
      '/explore',
      '/universe',
      '/saved',
      '/conversations/new',
      '/account/notifications',
      `/reel/${id}`,
    ])
      expect(bannerPlace(path, phone)).toEqual({ open: undefined, list: false, reading: false });
  });
});
