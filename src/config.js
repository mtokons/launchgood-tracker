const params = new URLSearchParams(globalThis.location?.search ?? '')

const MIN_REFRESH_SECONDS = 2

export const CONFIG = {
  apiBase: 'https://api.launchgood.com/v4',
  campaignId: Number(params.get('campaign')) || 467477,
  campaignName:
    params.get('name') ||
    'Help Establish Al-Ummah Mosque in Frankfurt – A Sadaqah Jariyah for Generations',
  campaignUrl:
    'https://www.launchgood.com/v4/campaign/help_establish_alummah_mosque_in_frankfurt__a_sadaqah_jariyah_for_generations',
  leaderboardUrl: 'https://www.launchgood.com/v4/givingtuesday',
  refreshMs:
    Math.max(MIN_REFRESH_SECONDS, Number(params.get('refresh')) || 5) * 1000,
  hiddenRefreshMs: 30_000,

  // The category shown as the main goal with the climb-to-#1 tree.
  focusCategory: params.get('focus') || 'supporters',

  // Each category reads one LaunchGood competition stream. "Most supporters" has
  // no confirmed public competition ID, so it is estimated by re-ranking the
  // "Most raised" top-100 stream by donor count (override with ?supporters=ID).
  categories: [
    {
      key: 'mosque',
      label: 'Mosque contest',
      icon: '🕌',
      competitionId: 912,
      metric: 'total',
    },
    {
      key: 'raised',
      label: 'Most raised',
      icon: '💰',
      competitionId: 909,
      metric: 'total',
    },
    {
      key: 'supporters',
      label: 'Most supporters',
      icon: '🤝',
      competitionId: Number(params.get('supporters')) || 909,
      metric: 'count',
      estimate: !params.get('supporters'),
    },
  ],

  // Leaderboard streams return IDs only; these names were read from the public
  // leaderboard. Unknown campaigns are shown as "Campaign #ID".
  knownNames: {
    467477: 'Al-Ummah Mosque Frankfurt (you)',
    467526: 'Al-Fazar Mosque in Dortmund',
    266124: '£4.3m to build Masjid Al Ummah',
    362644: 'Urgent Masjid Appeals',
    446887: 'Light of the Prophet Scholarship Fund',
    467810: "Dar al-Zahra Qur'an Programme",
    455238: 'Turn a Warehouse Into a Masjid – Al Hasanaat',
    465894: 'Help Hamza Academy Buy Its New Home',
    467902: 'Al Falah Foundation Mosque Donation',
    466855: 'First Islamic School in Newfoundland & Labrador',
    464885: 'Help Finish DMCC Masjid & Youth Centre Roof',
  },
}
