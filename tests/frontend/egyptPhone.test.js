import { describe, expect, test } from 'vitest';
import { cleanPhoneInput, normalizeEgyptPhone } from '../../src/utils/egyptPhone.js';

describe('egyptPhone', () => {
  test('typing letters or symbols never reaches the field', () => {
    expect(cleanPhoneInput('01286622370بيءس')).toBe('01286622370');
    expect(cleanPhoneInput('٠١٠١٢٣٤٥٦٧٨')).toBe('01012345678');
  });

  test('accepts the common ways people write a mobile number', () => {
    for (const raw of ['01012345678', '0101 234 5678', '0101-234-5678', '+201012345678', '00201012345678', '1012345678']) {
      expect(normalizeEgyptPhone(raw)).toBe('01012345678');
    }
  });

  test('rejects numbers that are not Egyptian mobiles', () => {
    for (const raw of ['', '0123', '01312345678', '0101234567', '010123456789', '021234567']) {
      expect(normalizeEgyptPhone(raw)).toBeNull();
    }
  });
});
