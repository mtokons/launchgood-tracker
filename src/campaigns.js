/**
 * The campaigns the Home tab tracks after GivingTuesday. Targets are the
 * phase-one requirements shown on each LaunchGood page, in EUR. `alreadyPaid`
 * is money paid outside LaunchGood; it counts toward the total and the target
 * (phase-one total = requirement + already paid).
 */
export const HOME_CAMPAIGNS = [
  {
    id: 467477,
    short: 'Al-Ummah Mosque',
    name: 'Al-Ummah Mosque in Frankfurt',
    requirementEUR: 350_000,
    alreadyPaidEUR: 0,
    deadline: '2026-12-22',
    deadlineLabel: '22 Dec 2026',
  },
  {
    id: 467526,
    short: 'Al-Fazar Mosque',
    name: 'Al-Fazar Mosque in Dortmund',
    requirementEUR: 300_000,
    alreadyPaidEUR: 90_000,
    deadline: '2027-03-31',
    deadlineLabel: 'March 2027',
  },
]
