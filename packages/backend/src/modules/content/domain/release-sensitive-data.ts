/**
 * What may never be released without a person (#674, D-418): the one data file of the release policy's sensitivity rules. Code applies it
 * (`release-policy.ts`); a model never edits it and can only add to it for one Scroll (a raise, never a lowering).
 *
 * The owner's categories are medicine, health, law, finance, political or religious history, current events and safety. Two things put a
 * Scroll in one: the catalogue (the system its topic belongs to) and the words it uses. Both lean toward holding: a false match sends a Scroll
 * to a person, who reads it as they do today, and a miss would publish a sensitive Scroll unread. A longer list is a safe change; a shorter
 * one, or a new topic in the catalogue that this file does not name, is the owner's to decide, with a new `SENSITIVITY_VERSION`.
 */

/** The version of this file's rules. Changing any list or number below is a new version, so a decision can be traced to the rules it was made under. */
export const SENSITIVITY_VERSION = 'release-sensitivity.v2';

export const SENSITIVE_CATEGORIES = [
  'medicine',
  'health',
  'law',
  'finance',
  'political_history',
  'religious_history',
  'current_events',
  'safety',
] as const;
export type SensitiveCategory = (typeof SENSITIVE_CATEGORIES)[number];

/**
 * Catalogue systems whose every topic is sensitive, with the categories they fall under. Exact system ids from the library plan.
 * - `human-body`: how organs and the immune system work is medicine and health to a reader who acts on it.
 * - `history`: code cannot tell political or religious history from other history, so every history topic waits for a person.
 */
export const SENSITIVE_SYSTEMS: Readonly<Record<string, readonly SensitiveCategory[]>> = {
  'human-body': ['medicine', 'health'],
  history: ['political_history', 'religious_history'],
};

/**
 * The systems the owner decided are ordinary. The catalogue is data now (D-419): a system a release adds is in neither list until the owner
 * decides it here, and a Scroll of its topics waits for a person (`unknown_topic`) until then, so a new system is never released unread by default.
 */
export const ORDINARY_SYSTEMS: readonly string[] = [
  'earth',
  'space',
  'machine-learning',
  'computing',
  // #1065, D-518: everyday machines, structures and measurements. The words of each Scroll are still scanned.
  'how-things-work',
];

/**
 * The keys of a stored Scroll document whose values are not the Scroll's words: its identity, versions, measures, integrity hash and the references one part
 * makes to another. Their values (a UUID, a hash, `s3`) are skipped when the document is scanned, because a run of four digits inside an identifier would
 * read as a year. Every other string of the document is scanned, so a field this list does not know is read like prose: the scan errs toward holding.
 */
export const NON_PROSE_KEYS: ReadonlySet<string> = new Set([
  'schemaVersion',
  'limitsVersion',
  'assetId',
  'explanationUnitId',
  'id',
  'stop',
  'anchorStop',
  'revealStage',
  'smallPrintAside',
  'measures',
  'integrity',
]);

/**
 * The keys of a stored document v3 whose values are not words (D-435): the keys above and the references one part of a v3 makes to another: the beat an
 * aside sits beside, the picture a beat shows, the part a linked phrase names, and the ids that a grid's cells, a chart's marks, a plan's regions and routes
 * and a state's lit parts hold (`SM/v3/document.ts`, `SM/v3/pictures.ts`). They are a set of their own and not part of {@link NON_PROSE_KEYS} because a
 * document v1 or v2 has keys of the same names that hold words (a diagram's parts, a kit's labels): adding them to the shared list would change what a v1 or
 * v2 document's prose is, and the scan of those is as it was.
 */
export const NON_PROSE_KEYS_V3: ReadonlySet<string> = new Set([
  ...NON_PROSE_KEYS,
  'anchorBeat',
  'picture',
  'part',
  'row',
  'column',
  'point',
  'nearest',
  'among',
  'from',
  'to',
  'lit',
  'region',
]);

/**
 * The years that read as the present or the near future: a Scroll that names one of 2023 to 2100 is about something recent or projected,
 * which is current events and ages out. Numeric policy values, versioned with the file.
 */
export const RECENT_YEAR_FROM = 2023;
export const RECENT_YEAR_TO = 2100;

/**
 * Words and phrases that put a Scroll in a category, matched as whole words and ignoring case. A trailing `*` accepts any ending of the stem
 * (`vaccin*` matches vaccine, vaccines, vaccination). Stems are chosen so that no ordinary word of the sciences matches by accident
 * (`monkey`, `emergence`, `explosion` and `revolution` are deliberately absent).
 */
export const SENSITIVE_KEYWORDS: Readonly<Record<SensitiveCategory, readonly string[]>> = {
  medicine: [
    'medicine',
    'medicines',
    'medical',
    'medication*',
    'drug',
    'drugs',
    'dose',
    'doses',
    'dosage',
    'prescri*',
    'symptom*',
    'diagnos*',
    'treatment*',
    'therapy',
    'therapies',
    'therapeutic',
    'disease*',
    'cancer*',
    'surgery',
    'surgical',
    'clinical',
    'patient*',
    'vaccin*',
    'antibiotic*',
    'overdose*',
    'pharmac*',
    'infection*',
  ],
  health: [
    'health*',
    'nutrition*',
    'diet',
    'diets',
    'dieting',
    'obesity',
    'depression',
    'depressed',
    'anxiety',
    'suicide',
    'suicidal',
    'pregnant',
    'pregnancy',
    'mental illness',
    'eating disorder*',
  ],
  law: [
    'legal',
    'illegal',
    'lawful',
    'unlawful',
    'lawsuit*',
    'lawyer*',
    'attorney*',
    'court',
    'courts',
    'statute*',
    'legislation',
    'legislature',
    'regulation*',
    'copyright*',
    'trademark*',
    'patent',
    'patents',
    'liability',
    'contract',
    'contracts',
    'criminal*',
    'crime',
    'crimes',
    'prosecut*',
    'verdict*',
    'constitutional',
  ],
  finance: [
    'financ*',
    'invest',
    'invests',
    'investing',
    'investment*',
    'investor*',
    'stock market',
    'stocks',
    'bond',
    'bonds',
    'loan',
    'loans',
    'mortgage*',
    'interest rate*',
    'tax',
    'taxes',
    'taxation',
    'crypto',
    'cryptocurrenc*',
    'bitcoin',
    'retirement',
    'savings',
    'inflation',
    'currency',
    'currencies',
    'trading',
    'trader*',
    'portfolio*',
    'insurance',
    'debt',
    'debts',
    'bank',
    'banks',
    'banking',
    'dividend*',
  ],
  political_history: [
    'election*',
    'vote',
    'votes',
    'voting',
    'voter*',
    'ballot*',
    'parliament*',
    'congress',
    'senate',
    'senator*',
    'president',
    'presidents',
    'prime minister*',
    'political',
    'politics',
    'politician*',
    'government',
    'governments',
    'regime',
    'regimes',
    'coup',
    'war',
    'wars',
    'warfare',
    'invasion*',
    'empire',
    'empires',
    'colonial',
    'colonialism',
    'propaganda',
    'ideology',
    'ideologies',
    'democracy',
    'democratic',
    'republic',
    'monarchy',
    'communism',
    'communist*',
    'fascism',
    'fascist*',
    'socialism',
    'capitalism',
    'sanctions',
    'terrorism',
    'terrorist*',
    'genocide',
  ],
  religious_history: [
    'religion',
    'religions',
    'religious',
    'church',
    'churches',
    'mosque*',
    'temple',
    'temples',
    'synagogue*',
    'bible',
    'biblical',
    'quran',
    'koran',
    'torah',
    'scripture*',
    'prayer',
    'prayers',
    'god',
    'gods',
    'goddess*',
    'divine',
    'holy',
    'sacred',
    'pope',
    'priest',
    'priests',
    'bishop*',
    'monk',
    'monks',
    'monastery',
    'pilgrim*',
    'crusade*',
    'christian*',
    'muslim*',
    'islam',
    'islamic',
    'jewish',
    'judaism',
    'hindu*',
    'buddhis*',
    'sikh*',
    'atheis*',
    'faith',
    'jesus',
    'allah',
    'heresy',
    'heretic*',
    'inquisition',
    'reformation',
    'theolog*',
  ],
  current_events: [
    'current event*',
    'breaking news',
    'news',
    'headline*',
    'this week',
    'this month',
    'this year',
    'last week',
    'last year',
    'yesterday',
    'recently',
    'right now',
    'these days',
    'nowadays',
    'ongoing',
    'pandemic',
    'covid*',
    'coronavirus',
  ],
  safety: [
    'safety',
    'unsafe',
    'safe to',
    'danger',
    'dangerous',
    'hazard*',
    'toxic*',
    'poison*',
    'emergency',
    'emergencies',
    'first aid',
    'injury',
    'injuries',
    'injured',
    'explosives',
    'bomb',
    'bombs',
    'firearm*',
    'weapon*',
    'self-harm',
    'do not attempt',
  ],
};
