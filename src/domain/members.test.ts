import { expect, it } from 'vitest';
import { memberSlug } from './members';

it('normaliza nome em slug', () => {
  expect(memberSlug('  José  da Silva ')).toBe('jose-da-silva');
  expect(memberSlug('Irmandade (Bazar/Brechó)')).toBe('irmandade-(bazar-brecho)');
});
