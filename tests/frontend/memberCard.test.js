import { memberCardMessage, memberCardWhatsappUrl } from '../../src/utils/memberCard.js';

vi.mock('../../src/api/subscriptions.js', () => ({ getGymMemberCode: vi.fn() }));

describe('member card WhatsApp link', () => {
  it('opens the member chat on the Egyptian number with the card message typed in', () => {
    const url = memberCardWhatsappUrl({ name: 'سارة', phone: '01012345678' });
    expect(url.startsWith('https://wa.me/201012345678?text=')).toBe(true);
    expect(decodeURIComponent(url.split('text=')[1])).toBe(memberCardMessage('سارة'));
  });
});
