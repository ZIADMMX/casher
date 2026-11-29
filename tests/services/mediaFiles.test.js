const media = require('../../electron/services/mediaFiles');

const PNG = 'data:image/png;base64,iVBORw0KGgo=';

test('a photo is stored as a file reference and read back identical', () => {
  const ref = media.save(PNG);
  expect(ref).toMatch(/^file:[0-9a-f-]{36}\.png$/);
  expect(media.load(ref)).toBe(PNG);
  media.remove(ref);
  expect(media.load(ref)).toBeNull();
});

test('values saved before this change (still base64) and non-images pass through', () => {
  expect(media.load(PNG)).toBe(PNG);
  expect(media.save('plain text')).toBe('plain text');
  expect(media.load('file:../../evil.png')).toBeNull();
});
