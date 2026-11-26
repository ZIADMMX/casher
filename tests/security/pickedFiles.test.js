const pickedFiles = require('../../electron/security/pickedFiles');

describe('picked files', () => {
  it('accepts a path the user picked, once', () => {
    pickedFiles.remember('C:\docs\a.pdf');
    expect(pickedFiles.consume('C:\docs\a.pdf')).toBe(true);
    expect(pickedFiles.consume('C:\docs\a.pdf')).toBe(false);
  });

  it('refuses a path nobody picked', () => {
    expect(pickedFiles.consume('C:\Users\owner\secret.docx')).toBe(false);
  });

  it('forgets a pick after it expires', () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-11-26T10:00:00'));
    pickedFiles.remember('C:\docs\b.pdf');
    jest.setSystemTime(new Date('2026-11-26T10:11:00'));
    expect(pickedFiles.consume('C:\docs\b.pdf')).toBe(false);
    jest.useRealTimers();
  });
});
