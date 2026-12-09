import { ageOn, fareBreakdown, passengerProblem, typeForAge } from './passenger-rules';

const departure = new Date('2027-06-10T08:00:00Z');

describe('FLT-12(b) passenger rules', () => {
  it('computes age on the departure date', () => {
    expect(ageOn(new Date('2015-06-10'), departure)).toBe(12);
    expect(ageOn(new Date('2015-06-11'), departure)).toBe(11);
    expect(ageOn(new Date('2025-06-11'), departure)).toBe(1);
  });

  it('maps ages to types at the 2 and 12 boundaries', () => {
    expect(typeForAge(12)).toBe('adult');
    expect(typeForAge(11)).toBe('child');
    expect(typeForAge(2)).toBe('child');
    expect(typeForAge(1)).toBe('infant');
    expect(typeForAge(0)).toBe('infant');
  });

  it('accepts a family with matching types', () => {
    expect(
      passengerProblem(
        [
          { type: 'adult', dateOfBirth: '1990-01-01' },
          { type: 'child', dateOfBirth: '2018-03-01' },
          { type: 'infant', dateOfBirth: '2026-01-01' },
        ],
        departure,
      ),
    ).toBeNull();
  });

  it('rejects a type that does not match the date of birth', () => {
    expect(
      passengerProblem(
        [
          { type: 'adult', dateOfBirth: '1990-01-01' },
          { type: 'child', dateOfBirth: '2026-01-01', firstName: 'Mona' },
        ],
        departure,
      ),
    ).toMatch(/Mona will be an infant/);
    expect(passengerProblem([{ type: 'adult', dateOfBirth: '2016-01-01' }], departure)).toMatch(/child/);
    expect(passengerProblem([{ type: 'adult', dateOfBirth: '2028-01-01' }], departure)).toMatch(/born after/);
  });

  it('needs an adult and no more infants than adults', () => {
    expect(passengerProblem([{ type: 'child', dateOfBirth: '2018-01-01' }], departure)).toMatch(/at least one adult/);
    expect(
      passengerProblem(
        [
          { type: 'adult', dateOfBirth: '1990-01-01' },
          { type: 'infant', dateOfBirth: '2026-01-01' },
          { type: 'infant', dateOfBirth: '2026-02-01' },
        ],
        departure,
      ),
    ).toMatch(/own adult/);
  });

  it('charges infants 10% of the cabin fare', () => {
    expect(fareBreakdown(250, [{ type: 'adult' }, { type: 'child' }, { type: 'infant' }])).toEqual({
      adults: 1,
      children: 1,
      infants: 1,
      adultFare: 250,
      childFare: 250,
      infantFare: 25,
      fareTotal: 525,
    });
    expect(fareBreakdown(199.99, [{ type: 'adult' }, { type: 'infant' }]).fareTotal).toBe(219.99);
  });
});
