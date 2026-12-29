import type { LibrarySystem, SystemRecipes } from './plan.js';

/**
 * The human body: how blood, nerves and the immune system work. Physiology only: no recipe gives
 * medical advice, diagnosis or treatment.
 */
export const humanBodySystem = {
  id: 'human-body',
  meaning: 'How the organs and systems of the human body work.',
  sceneFamily: 'archipelago.v1',
  haze: 'coral',
  topics: [
    {
      id: 'human-body.heart-and-blood',
      meaning: 'The heart and blood vessels move blood, and with it oxygen, around the body.',
      sceneFamily: 'ridged.v1',
      facets: [
        {
          id: 'human-body.heart-and-blood.pumping',
          meaning: 'The heart’s chambers and valves pump blood in a repeating cycle.',
        },
        {
          id: 'human-body.heart-and-blood.pressure',
          meaning: 'Blood pressure depends on the heart’s output and on how much the vessels resist flow.',
        },
        {
          id: 'human-body.heart-and-blood.oxygen',
          meaning: 'Haemoglobin picks up oxygen in the lungs and releases it where it is needed.',
        },
      ],
    },
    {
      id: 'human-body.nervous-system',
      meaning: 'Nerve cells send signals along their length and between one another.',
      facets: [
        {
          id: 'human-body.nervous-system.signal',
          meaning: 'A nerve cell fires a brief electrical impulse, an action potential, along its length.',
        },
        {
          id: 'human-body.nervous-system.synapse',
          meaning: 'Chemical messengers carry the signal across the gap between two cells.',
        },
        {
          id: 'human-body.nervous-system.reflex',
          meaning: 'Short circuits through the spinal cord produce fast, automatic responses.',
        },
      ],
    },
    {
      id: 'human-body.immune-system',
      meaning: 'The immune system recognises and responds to threats such as infections.',
      sceneFamily: 'terraced.v1',
      facets: [
        {
          id: 'human-body.immune-system.innate',
          meaning: 'Fast, general defences respond within hours without earlier exposure.',
        },
        {
          id: 'human-body.immune-system.adaptive',
          meaning: 'Lymphocytes learn a specific threat and tailor a response to it.',
        },
        {
          id: 'human-body.immune-system.memory',
          meaning: 'After exposure or vaccination, memory cells let the next response start faster.',
        },
      ],
    },
  ],
} as const satisfies LibrarySystem;

const system = 'human-body';

export const humanBodyRecipes = {
  'cardiac-cycle': {
    explanationUnitId: 'human-body-heart-cardiac-cycle-v1',
    assetId: 'c1410283-322e-4117-8fe4-0390bd790dbb',
    systemId: system,
    topicId: 'human-body.heart-and-blood',
    facetId: 'human-body.heart-and-blood.pumping',
    brief:
      'Werner Forssmann pushed a thin tube into his own arm and on into his heart, and walked to the X-ray room to prove it. Show what the heart does around the tube in one beat.',
    pages: ['https://en.wikipedia.org/wiki/Werner_Forssmann', 'https://en.wikipedia.org/wiki/Cardiac_cycle'],
  },
  'blood-pressure': {
    explanationUnitId: 'human-body-heart-blood-pressure-v1',
    assetId: 'efbdc415-b0aa-4682-b704-28cc9c4adc62',
    systemId: system,
    topicId: 'human-body.heart-and-blood',
    facetId: 'human-body.heart-and-blood.pressure',
    brief:
      'Stephen Hales, a clergyman, put a glass tube into the artery of a horse to see how high its blood would stand. Show what holds the blood up in the tube.',
    pages: ['https://en.wikipedia.org/wiki/Stephen_Hales', 'https://en.wikipedia.org/wiki/Blood_pressure'],
  },
  'oxygen-transport': {
    explanationUnitId: 'human-body-heart-oxygen-transport-v1',
    assetId: '24bdb613-1927-4527-96a2-7977e96c2c67',
    systemId: system,
    topicId: 'human-body.heart-and-blood',
    facetId: 'human-body.heart-and-blood.oxygen',
    brief:
      'Three men went up in the balloon Zénith in 1875 with bags of oxygen beside them, and only one came down alive. Show how blood takes up oxygen, and why it fails up there.',
    pages: [
      'https://en.wikipedia.org/wiki/Z%C3%A9nith_(balloon)',
      'https://en.wikipedia.org/wiki/Joseph_Croc%C3%A9-Spinelli',
      'https://en.wikipedia.org/wiki/Hemoglobin',
    ],
  },
  'action-potential': {
    explanationUnitId: 'human-body-nerves-action-potential-v1',
    assetId: 'fc9863c0-0ea1-47d8-8242-49dac1d401ab',
    systemId: system,
    topicId: 'human-body.nervous-system',
    facetId: 'human-body.nervous-system.signal',
    brief:
      'Alan Hodgkin and Andrew Huxley put a wire inside a nerve of a squid just before the war, and finished the work after it. Show how the signal runs along the nerve.',
    pages: ['https://en.wikipedia.org/wiki/Alan_Hodgkin', 'https://en.wikipedia.org/wiki/Squid_giant_axon'],
  },
  'synapse-signalling': {
    explanationUnitId: 'human-body-nerves-synapse-v1',
    assetId: '6aa7d57d-85dc-451d-a19c-cd27156b178d',
    systemId: system,
    topicId: 'human-body.nervous-system',
    facetId: 'human-body.nervous-system.synapse',
    brief:
      'How a nerve signal crosses the gap between two cells, through the night Otto Loewi dreamt his experiment with two frog hearts. Show what crosses the gap.',
    pages: ['https://en.wikipedia.org/wiki/Otto_Loewi', 'https://en.wikipedia.org/wiki/Chemical_synapse'],
  },
  'reflex-arc': {
    explanationUnitId: 'human-body-nerves-reflex-v1',
    assetId: '7abbb071-b217-4352-a01d-ab1d40a31642',
    systemId: system,
    topicId: 'human-body.nervous-system',
    facetId: 'human-body.nervous-system.reflex',
    brief:
      'Robert Whytt, a doctor in Edinburgh, showed on a frog that a leg can draw back without the brain, as long as the spinal cord is whole. Show the way the signal takes.',
    pages: [
      'https://en.wikipedia.org/wiki/Robert_Whytt',
      'https://en.wikipedia.org/wiki/Reflex_arc',
      'https://en.wikipedia.org/wiki/Patellar_reflex',
    ],
  },
  'innate-immunity': {
    explanationUnitId: 'human-body-immune-innate-v1',
    assetId: '6045eacb-8f65-4ecf-98bd-915f6c73c91a',
    systemId: system,
    topicId: 'human-body.immune-system',
    facetId: 'human-body.immune-system.innate',
    brief:
      'Élie Metchnikoff put a thorn into the larva of a starfish and saw cells come to eat it. Show what the cells do.',
    pages: ['https://en.wikipedia.org/wiki/%C3%89lie_Metchnikoff', 'https://en.wikipedia.org/wiki/Phagocytosis'],
  },
  'adaptive-immunity': {
    explanationUnitId: 'human-body-immune-adaptive-v1',
    assetId: '3e694644-2f27-4a20-9565-2c0a4903da05',
    systemId: system,
    topicId: 'human-body.immune-system',
    facetId: 'human-body.immune-system.adaptive',
    brief:
      'Dog teams carried the medicine against diphtheria across Alaska to Nome in the winter of 1925. Show what the medicine does in the body.',
    pages: [
      'https://en.wikipedia.org/wiki/1925_serum_run_to_Nome',
      'https://en.wikipedia.org/wiki/Diphtheria_antitoxin',
    ],
  },
  'immune-memory': {
    explanationUnitId: 'human-body-immune-memory-v1',
    assetId: '487b2849-52b5-4465-ae8d-49111f99a99f',
    systemId: system,
    topicId: 'human-body.immune-system',
    facetId: 'human-body.immune-system.memory',
    brief:
      'Edward Jenner, a milkmaid, a cow called Blossom and the gardener’s boy James Phipps, who was given cowpox so that he would never have smallpox. Show what the body remembers.',
    pages: [
      'https://en.wikipedia.org/wiki/Edward_Jenner',
      'https://en.wikipedia.org/wiki/James_Phipps',
      'https://en.wikipedia.org/wiki/Immunological_memory',
    ],
  },
} as const satisfies SystemRecipes<typeof humanBodySystem>;
