import { describe, expect, it } from 'vitest';
import { matchSpokenTeamCode } from './speechCode';

const acceptedCodes = new Set(['MEX', 'RSA', 'CIV', 'CC', 'FWC']);

describe('matchSpokenTeamCode', () => {
  it('matches direct known codes', () => {
    expect(matchSpokenTeamCode(['MEX'], acceptedCodes)).toBe('MEX');
    expect(matchSpokenTeamCode(['rsa'], acceptedCodes)).toBe('RSA');
    expect(matchSpokenTeamCode(['CIV'], acceptedCodes)).toBe('CIV');
    expect(matchSpokenTeamCode(['cc'], acceptedCodes)).toBe('CC');
    expect(matchSpokenTeamCode(['FWC'], acceptedCodes)).toBe('FWC');
  });

  it('matches spelled letter sequences', () => {
    expect(matchSpokenTeamCode(['eme e xis'], acceptedCodes)).toBe('MEX');
    expect(matchSpokenTeamCode(['erre esse a'], acceptedCodes)).toBe('RSA');
    expect(matchSpokenTeamCode(['cê i vê'], acceptedCodes)).toBe('CIV');
    expect(matchSpokenTeamCode(['cê cê'], acceptedCodes)).toBe('CC');
    expect(matchSpokenTeamCode(['efe dábliu cê'], acceptedCodes)).toBe('FWC');
  });

  it('matches separated single letters', () => {
    expect(matchSpokenTeamCode(['m e x'], acceptedCodes)).toBe('MEX');
  });

  it('uses the first valid alternative', () => {
    expect(matchSpokenTeamCode(['México', 'erre esse a', 'cê i vê'], acceptedCodes)).toBe('RSA');
  });

  it('returns null for unknown phrases and country names', () => {
    expect(matchSpokenTeamCode(['México'], acceptedCodes)).toBeNull();
    expect(matchSpokenTeamCode(['Costa do Marfim'], acceptedCodes)).toBeNull();
    expect(matchSpokenTeamCode(['código MEX'], acceptedCodes)).toBeNull();
    expect(matchSpokenTeamCode(['abc'], acceptedCodes)).toBeNull();
  });
});
