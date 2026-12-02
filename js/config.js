// Static app constants. No side effects: safe to import from core/ (browser, worker, Node).

export const APP_VERSION = '2.0.0-dev.21';   // bump to invalidate the browser cache

// >>> FILL IN: OAuth client ID (ends in .apps.googleusercontent.com)
export const CLIENT_ID = '975581090195-pgfv9ptq40fkp728151hqpru116pg732.apps.googleusercontent.com';

// Same sheet as in Verwaltung.gs. Public is fine: reading needs sign-in + sharing.
export const SPREADSHEET_ID = '1zdOvoRee2icshaSQLdiTZmFX8YebBgEtNUZ7wPRa5do';

// Time zone of the spreadsheet (File → Settings). Serial date-times are wall-clock in this zone.
export const SHEET_TIMEZONE = 'Europe/Vienna';

export const TABS = {
  config: 'config',
  legacy: 'legacy',
  spiele: 'Spiele',
  players: 'players',
  aliases: 'aliases',
  corrections: 'corrections',
  management_log: 'management_log',   // Phase 18a: read to show what a Verwaltung action did
  fotos: 'fotos',                     // Phase 18b: one row per photo (written by Fotos.gs); optional tab
  turniere: 'turniere',               // Phase 18: one row per tournament (settings); optional tab
  turnier_teilnehmer: 'turnier_teilnehmer',   // Phase 18: who plays in which tournament; optional tab
  turnier_ergebnisse: 'turnier_ergebnisse',   // Phase 18: responses of the Turnierergebnis form; optional tab
  app_corrections: 'app_corrections',  // Phase 18d: game edits made in the app (written by Fotos.gs); optional tab
};

// Tabs that may not exist yet: if the sheet doesn't have them, they are read as empty (io/sheets.js).
export const OPTIONAL_TABS = ['fotos', 'turniere', 'turnier_teilnehmer', 'turnier_ergebnisse', 'app_corrections'];

// Column headers per tab, matched case-insensitively (trimmed, spaces collapsed).
// Each entry lists accepted header spellings; the first one is canonical.
export const COLUMNS = {
  config:      { key: ['key'], value: ['value'] },
  legacy:      { timestamp: ['timestamp'], w1: ['winner1'], w2: ['winner2'],
                 l1: ['loser1'], l2: ['loser2'], source_row: ['source_row'] },
  spiele:      { timestamp: ['Zeitstempel', 'Timestamp'], w1: ['Sieger 1'], w2: ['Sieger 2'],
                 l1: ['Verlierer 1'], l2: ['Verlierer 2'] },
  players:     { id: ['id'], display_name: ['display_name'], active: ['active'], google_accounts: ['google_accounts'] },
  aliases:     { name: ['name'], player_id: ['player_id'] },
  corrections: { game_ref: ['game_ref'], action: ['action'], note: ['note'], played_at: ['played_at'],
    wrong_player: ['wrong_player'], right_player: ['right_player'] },
  management_log: { timestamp: ['timestamp'], action: ['action'], player_id: ['player_id'], old_value: ['old_value'],
    new_value: ['new_value'], status: ['status'] },
  // Since 2 Dec 2026 an app edit is one `set` row with the whole result (winners, losers, played_at). The columns
  // wrong_player / right_player are only read for older rows (swap / replace written before).
  app_corrections: { timestamp: ['timestamp'], game_ref: ['game_ref'], action: ['action'], winners: ['winners'],
    losers: ['losers'], played_at: ['played_at'], wrong_player: ['wrong_player'], right_player: ['right_player'], by: ['by'] },
};

// Optional columns: missing ones are not an error.
export const OPTIONAL_COLUMNS = {
  legacy: ['source_row'],
  corrections: ['note', 'played_at', 'wrong_player', 'right_player'],
  app_corrections: ['winners', 'losers', 'played_at', 'wrong_player', 'right_player', 'by'],
  players: ['google_accounts'],
};

// Keys of the `config` tab in the sheet. RULE: every tunable constant of the app is a key here
// and a row in the config tab. The LIVE values always come from that tab; `value` is only a
// fallback for a key that is missing, empty or invalid there (the loader then raises an issue).
// `type` drives parsing; `min`/`max` bound valid numbers (inclusive).
export const CONFIG_DEFAULTS = {
  // data + Elo
  responses_valid_from:          { type: 'datetime', value: null },  // set in the sheet: 2026-11-17 08:00:00
  k_single:                      { type: 'number',  value: 40,   min: 0.001 },
  k_double:                      { type: 'number',  value: 20,   min: 0.001 },
  start_rating:                  { type: 'number',  value: 1400, min: 0.001 },
  asymptotic_init:               { type: 'boolean', value: false },
  asymptotic_init_rounds:        { type: 'integer', value: 5,    min: 1 },
  // filters
  default_min_games:             { type: 'integer', value: 20,   min: 0 },
  default_min_games_single:      { type: 'integer', value: 15,   min: 0 },   // min-games default in the Einzel mode
  default_min_games_double:      { type: 'integer', value: 10,   min: 0 },   // … in the Doppel mode
  default_inactivity_days:       { type: 'integer', value: 30,   min: 0 },   // 0 = filter off
  // dashboard
  dashboard_days:                { type: 'integer', value: 7,    min: 1 },   // curves, Δ in leaderboard, recent upset
  dashboard_games:               { type: 'integer', value: 50,   min: 1 },   // curves: last N games if that covers more
  leaderboard_form_results:      { type: 'integer', value: 5,    min: 1 },   // last results shown per player
  rising_star_days:              { type: 'integer', value: 7,    min: 1 },
  rising_star_min_games:         { type: 'integer', value: 3,    min: 1 },   // own games within those days
  // statistics
  form_games:                    { type: 'integer', value: 10,   min: 1 },
  best_run_max_games:            { type: 'integer', value: 50,   min: 1 },
  smooth_sd_games:               { type: 'number',  value: 20,   min: 0.001 }, // Gaussian SD on game axes
  smooth_sd_days:                { type: 'number',  value: 14,   min: 0.001 }, // Gaussian SD on the date axis
  movement_window:               { type: 'integer', value: 50,   min: 1 },
  movement_calm_percentile:      { type: 'number',  value: 25,   min: 0, max: 100 },
  movement_turbulent_percentile: { type: 'number',  value: 75,   min: 0, max: 100 },
  h2h_min_games:                 { type: 'integer', value: 5,    min: 1 },
  team_min_games:                { type: 'integer', value: 5,    min: 1 },   // doubles together before a team is ranked
  calibration_bins:              { type: 'integer', value: 10,   min: 1 },
  upsets_list_length:            { type: 'integer', value: 20,   min: 1 },   // rows in the Überraschungen view
  recent_games:                  { type: 'integer', value: 3,    min: 1 },   // Letzte Spiele (Übersicht, profile)
  recent_games_expanded:         { type: 'integer', value: 10,   min: 1 },   // … after „Mehr anzeigen“
  games_page_size:               { type: 'integer', value: 50,   min: 1 },   // Alle Spiele: rows per „Weitere laden“
  focus_default_count:           { type: 'integer', value: 3,    min: 0, max: 8 }, // players highlighted when none chosen
  // app shell
  default_x_axis:                { type: 'enum',    value: 'game', options: ['date', 'game', 'own'] },
  auto_refresh_seconds:          { type: 'integer', value: 60,   min: 0 },   // reload on return to the app if older; 0 = off
  // form links (Phase 10): only in the sheet, never in this public code. optional: empty = no link, no issue
  form_result_url:               { type: 'url',     value: '', optional: true },   // Ergebnis form
  form_support_url:              { type: 'url',     value: '', optional: true },   // Support form
  form_management_url:           { type: 'url',     value: '', optional: true },   // Verwaltung form
  // Tisch (Phase 11): question IDs of the Ergebnis form for pre-filled result links (optional, only in the sheet)
  form_result_entry_winner1:     { type: 'string',  value: '', optional: true },
  form_result_entry_winner2:     { type: 'string',  value: '', optional: true },
  form_result_entry_loser1:      { type: 'string',  value: '', optional: true },
  form_result_entry_loser2:      { type: 'string',  value: '', optional: true },
  // Phase 18a: entering in the app. Question IDs and section numbers are written by writeFormIds (Verwaltung.gs).
  form_support_entry_topic:      { type: 'string',  value: '', optional: true },   // Support: „Worum geht's?“
  form_support_entry_description: { type: 'string', value: '', optional: true },   // … „Beschreibung“
  form_support_entry_game:       { type: 'string',  value: '', optional: true },   // … „Betroffenes Spiel“
  form_support_entry_name:       { type: 'string',  value: '', optional: true },   // … „Dein Name“
  // the choices of „Worum geht's?“ exactly as in the form (writeFormIds writes them; a wrong choice drops the response)
  form_support_topics:           { type: 'names',   value: ['Fehler / Problem', 'Falsches Spielergebnis', 'Idee / Vorschlag', 'Sonstiges'], optional: true },
  form_management_entry_action:  { type: 'string',  value: '', optional: true },   // Verwaltung: „Aktion“
  form_management_entry_new_player: { type: 'string', value: '', optional: true }, // … „Neuer Spieler“
  form_management_entry_new_account: { type: 'string', value: '', optional: true }, // … „Google-Konto (optional)“
  form_management_entry_old_name: { type: 'string', value: '', optional: true },   // … „Alter Name“
  form_management_entry_new_name: { type: 'string', value: '', optional: true },   // … „Neuer Name“
  form_management_entry_inactive_player: { type: 'string', value: '', optional: true }, // … „Inaktiver Spieler“
  form_management_entry_active_player: { type: 'string', value: '', optional: true },   // … „Aktiver Spieler“
  form_management_entry_merge_from: { type: 'string', value: '', optional: true }, // … „Doppelter Eintrag“
  form_management_entry_merge_into: { type: 'string', value: '', optional: true }, // … „Zusammenführen mit“
  form_management_entry_account_player: { type: 'string', value: '', optional: true }, // … „Spieler“
  form_management_entry_account: { type: 'string',  value: '', optional: true },   // … „Google-Konto“
  form_management_page_add:      { type: 'integer', value: null, min: 1, optional: true },   // section numbers of the six branches
  form_management_page_rename:   { type: 'integer', value: null, min: 1, optional: true },
  form_management_page_activate: { type: 'integer', value: null, min: 1, optional: true },
  form_management_page_deactivate: { type: 'integer', value: null, min: 1, optional: true },
  form_management_page_merge:    { type: 'integer', value: null, min: 1, optional: true },
  form_management_page_accounts: { type: 'integer', value: null, min: 1, optional: true },
  // Phase 18c: the Verwaltung section „Turnier“ (added by setupTurnier, IDs by writeFormIds)
  form_management_entry_tournament: { type: 'string', value: '', optional: true },   // … „Turnier-ID“
  form_management_entry_step:    { type: 'string',  value: '', optional: true },   // … „Schritt“
  form_management_entry_draw:    { type: 'string',  value: '', optional: true },   // … „Auslosung“
  form_management_page_turnier:  { type: 'integer', value: null, min: 1, optional: true },
  // e-mail addresses (comma-separated) that see „Spieler verwalten“ in the app. Only hides the pages: the form's sharing protects it
  management_accounts:           { type: 'names',   value: null, optional: true },
  // Phase 18b: photos. photos_url = the web app of Fotos.gs (only in the sheet). optional: empty = no photos anywhere
  photos_url:                    { type: 'url',     value: '', optional: true },
  photos_max_edge:               { type: 'integer', value: 1600, min: 320 },    // full image: longest edge in px
  photos_thumb_edge:             { type: 'integer', value: 256,  min: 64 },     // square preview / profile picture in px
  photos_jpeg_quality:           { type: 'number',  value: 0.82, min: 0.3, max: 0.95 },
  photos_per_day:                { type: 'integer', value: 30,   min: 1 },      // uploads per account and day (checked by Fotos.gs)
  // Phase 18d: a game can be edited in the app this long after it was entered, by its players (Verwaltung: always).
  // Checked by Fotos.gs (the rule) and the app (whether the button shows).
  edit_window_hours:             { type: 'number',  value: 24,   min: 0 },
  photos_cache_mb:               { type: 'integer', value: 150,  min: 10 },     // full images kept on the device (previews always)
  // Phase 18: tournaments. The Turnierergebnis form (written by setupTurnier in Turnier.gs, entry IDs by writeFormIds)
  form_tournament_url:           { type: 'url',     value: '', optional: true },
  form_tournament_entry_tournament: { type: 'string', value: '', optional: true },
  form_tournament_entry_match:   { type: 'string',  value: '', optional: true },
  form_tournament_entry_pairing: { type: 'string',  value: '', optional: true },
  form_tournament_entry_set1:    { type: 'string',  value: '', optional: true },
  form_tournament_entry_set2:    { type: 'string',  value: '', optional: true },
  form_tournament_entry_set3:    { type: 'string',  value: '', optional: true },
  form_tournament_entry_set4:    { type: 'string',  value: '', optional: true },
  form_tournament_entry_set5:    { type: 'string',  value: '', optional: true },
  form_tournament_entry_set6:    { type: 'string',  value: '', optional: true },
  form_tournament_entry_set7:    { type: 'string',  value: '', optional: true },
  tournament_suggestions:        { type: 'integer', value: 3,  min: 1, max: 8 },   // „Als Nächstes“ on the tournament page
  tournament_game_minutes:       { type: 'integer', value: 12, min: 3 },           // time estimate until enough results are in
  tournament_card_days:          { type: 'integer', value: 7, min: 0, max: 60 },    // Phase 18c: Übersicht card with the winner, days after the end
  poster_masthead:               { type: 'string',  value: 'Top Spin' },           // Phase 19: name of the monthly wall newspaper ({monat} {jahr} … allowed)
  poster_issue:                  { type: 'string',  value: 'Ausgabe {monat}/{jahr}', optional: true },   // Phase 19: issue line; {monat} {jahr} {jahr4} {nr} {monatsname}; empty = none
  poster_max_badges:             { type: 'integer', value: 12, min: 1, max: 40 },  // Phase 19: badge groups shown on the poster
  qr_style:                      { type: 'string',  value: 'rund' },               // Phase 18c: QR code modules: rund · punkte · eckig
  qr_eyes:                       { type: 'string',  value: 'schlaeger' },          // Phase 18c: QR code eyes: schlaeger (ring + racket) · schlaeger-rund · quadrat
  qr_color:                      { type: 'string',  value: '#1D5E46' },            // Phase 18c (27 Nov): colour of the whole QR code (#rrggbb, dark)
  qr_racket_color:               { type: 'string',  value: '#D0571F', optional: true },   // … of the rackets in the eyes (empty = qr_color)
  // Phase 17: usage counting (app/usage.js) via the hidden „Nutzung“ form. optional: empty = no counting
  form_usage_url:                { type: 'url',     value: '', optional: true },
  form_usage_entry_device:       { type: 'string',  value: '', optional: true },
  form_usage_entry_date:         { type: 'string',  value: '', optional: true },
  form_usage_entry_version:      { type: 'string',  value: '', optional: true },
  form_usage_entry_counts:       { type: 'string',  value: '', optional: true },
  suggestions_count:             { type: 'integer', value: 5,    min: 1 },   // Tisch: „Wer sollte als Nächstes spielen?“
  suggestions_recent_days:       { type: 'integer', value: 28,   min: 1 },   // … pairs that rarely met in these days get a bonus
  // Abzeichen (Phase 12). Lists: comma-separated; a longer list = more levels, no code change needed.
  achievement_tier_names:        { type: 'names',   value: ['Gebietsliga', 'Landesliga', 'Bundesliga', 'Champions League', 'Universumsliga', 'Götterliga'] },
  achievement_rank_min_games:    { type: 'integer', value: 20,   min: 0 },   // Platz for badges: min games by then …
  achievement_rank_active_days:  { type: 'integer', value: 30,   min: 1 },   // … and a game within these days
  achievement_games_levels:      { type: 'list',    value: [50, 250, 500, 1000], min: 1 },
  achievement_days_levels:       { type: 'list',    value: [10, 50, 100, 200], min: 1 },
  achievement_weeks_levels:      { type: 'list',    value: [4, 12, 26], min: 1 },
  achievement_opponents_levels:  { type: 'list',    value: [5, 10, 15], min: 1 },
  achievement_all_beaten_min:    { type: 'integer', value: 8,    min: 1 },   // Alle besiegt / Jeden fünfmal: at least this many opponents
  achievement_each_wins:         { type: 'integer', value: 5,    min: 1 },   // Jeden fünfmal: wins against each …
  achievement_each_min_games:    { type: 'integer', value: 10,   min: 1 },   // … opponent with at least this many singles
  achievement_win_streak_levels: { type: 'list',    value: [5, 8, 12], min: 1 },
  achievement_comeback_losses:   { type: 'integer', value: 4,    min: 1 },
  achievement_subscription_wins: { type: 'integer', value: 5,    min: 1 },   // Abo
  achievement_perfect_week_wins: { type: 'integer', value: 5,    min: 1 },
  achievement_giant_chance_levels: { type: 'list',  value: [0.3, 0.2, 0.1], min: 0, max: 1 },
  achievement_underdog_streak:   { type: 'integer', value: 3,    min: 1 },
  achievement_unlucky_chance:    { type: 'number',  value: 0.9,  min: 0.5, max: 1 },
  achievement_podium_rank:       { type: 'integer', value: 3,    min: 1 },   // Aufs Podest
  achievement_leader_days_levels: { type: 'list',   value: [7, 30, 90], min: 1 },
  achievement_elo_levels:        { type: 'list',    value: [1500, 1550, 1600, 1650], min: 0 },
  achievement_rocket_points:     { type: 'number',  value: 50,   min: 1 },
  achievement_rising_star_levels: { type: 'list',   value: [1, 3, 10], min: 1 },
  achievement_balanced_levels:   { type: 'list',    value: [5, 10], min: 1 },
  achievement_duel_levels:       { type: 'list',    value: [50, 100], min: 1 },
  achievement_partner_levels:    { type: 'list',    value: [3, 6, 10], min: 1 },
  achievement_dream_team_wins:   { type: 'integer', value: 20,   min: 1 },
  achievement_early_hour:        { type: 'number',  value: 8,    min: 0, max: 24 },
  achievement_late_hour:         { type: 'number',  value: 17,   min: 0, max: 24 },
  achievement_marathon_games:    { type: 'integer', value: 6,    min: 2 },
  achievement_busy_day_games:    { type: 'integer', value: 10,   min: 2 },
  achievement_lucky_numbers:     { type: 'list',    value: [1444, 1555, 1666], min: 0 },
  achievement_balance_min_games: { type: 'integer', value: 50,   min: 2 },
  achievement_jubilee_games:     { type: 'integer', value: 100,  min: 1 },
  // Phase 19b: tournaments, sets, photos
  achievement_tournament_levels:     { type: 'list',    value: [1, 3, 10], min: 1 },
  achievement_tournament_win_levels: { type: 'list',    value: [1, 3, 5], min: 1 },
  achievement_deuce_points:          { type: 'integer', value: 15, min: 12 },
  achievement_photo_levels:          { type: 'list',    value: [1, 10, 50], min: 1 },
  achievement_photo_games_levels:    { type: 'list',    value: [1, 5, 20], min: 1 },
  session_gap_minutes:           { type: 'integer', value: 20,   min: 1 },   // Abzeichen (Marathon), later the Labor
  // Phase 15: Jahresrückblick season (teaser on the Übersicht); from > until wraps the new year
  year_review_from:              { type: 'monthday', value: [12, 1] },
  year_review_until:             { type: 'monthday', value: [1, 31] },
  // Phase 17: same players and result within this many minutes → „Möglicherweise doppelt eingetragen“ (0 = off)
  duplicate_window_minutes:      { type: 'integer', value: 5,    min: 0 },
  // Phase 13: Zeitraum and Monatssieger
  default_time_range:            { type: 'enum',    value: 'gesamt', options: ['gesamt', 'monat', 'vormonat', 'jahr'] },
  monthly_min_games:             { type: 'integer', value: 10,   min: 1 },   // Monatsaufsteiger: games in the month
  achievement_monthly_levels:    { type: 'list',    value: [1, 3, 6], min: 1 },   // Monatsaufsteiger: how often, per level
  // Phase 14: Prognose (Monte Carlo to the month end)
  forecast_simulations:          { type: 'integer', value: 10000, min: 100 },  // runs for the Prognose page
  forecast_quick_simulations:    { type: 'integer', value: 1000, min: 100 },   // runs per Spitzenspiel pairing and backtest point
  forecast_rate_days:            { type: 'integer', value: 28,   min: 1 },     // pace (games per workday) from these last days
  forecast_uncertainty_scale:    { type: 'number',  value: 1.0,  min: 0 },     // × spread of the Elo-Wert (0 = Elo-Wert is the true strength)
  // Phase 16: Labor
  lab_hot_hand_streak:           { type: 'integer', value: 3,    min: 1 },     // Hot / Cold Hand: games after this many wins / losses in a row
  lab_null_simulations:          { type: 'integer', value: 500,  min: 50 },    // made-up histories for the comparison with chance
  lab_min_samples:               { type: 'integer', value: 30,   min: 1 },     // games per group before an analysis is shown
};

// ───────── Technical constants (not in the config tab) ─────────
// These are needed before the config tab can be read (sign-in, the request that reads it)
// or are storage names, so they cannot live in the sheet.
// Reading the sheet (required) and the account's e-mail address (not a sensitive scope, no warning screen).
// Without the e-mail, Google's tokeninfo doesn't name the account: no „Angemeldet als …“, no „Ich“ from the
// account, and the photo web app (Fotos.gs) refuses the token. Fixed 24 Nov 2026.
export const SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets.readonly';
export const EMAIL_SCOPE = 'https://www.googleapis.com/auth/userinfo.email';
export const SCOPE = `${EMAIL_SCOPE} ${SHEETS_SCOPE}`;
export const TOKEN_MARGIN_SECONDS = 60;   // treat the access token as expired this much earlier
export const FETCH_TIMEOUT_MS = 20000;    // give up on the Sheets request after this
export const STORAGE_PREFIX = 'tt-elo';   // localStorage keys and IndexedDB name
