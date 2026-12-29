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
      'How one heartbeat moves blood. The cardiac cycle alternates a period when the heart muscle relaxes and refills with a period when it contracts and pumps. Step through the stages of filling and contraction, showing how the valves keep blood moving one way and how the right side serves the lungs while the left side serves the rest of the body. Keep to normal physiology: describe no diseases, and give no heart rate as a rule for any person.',
    pages: ['https://en.wikipedia.org/wiki/Cardiac_cycle'],
  },
  'blood-pressure': {
    explanationUnitId: 'human-body-heart-blood-pressure-v1',
    assetId: 'efbdc415-b0aa-4682-b704-28cc9c4adc62',
    systemId: system,
    topicId: 'human-body.heart-and-blood',
    facetId: 'human-body.heart-and-blood.pressure',
    brief:
      'What sets blood pressure. Vascular resistance is the resistance blood must overcome to flow through the circulation, and in the fluid version of Ohm’s law the pressure difference equals the flow multiplied by the resistance. Narrowing the arteries and arterioles raises resistance and widening them lowers it. Explain how the pressure difference responds to a change in flow and in resistance in words, with no numbers at all. This is physiology, not medical advice: give no target numbers, diagnosis or treatment.',
    pages: ['https://en.wikipedia.org/wiki/Vascular_resistance'],
  },
  'oxygen-transport': {
    explanationUnitId: 'human-body-heart-oxygen-transport-v1',
    assetId: '24bdb613-1927-4527-96a2-7977e96c2c67',
    systemId: system,
    topicId: 'human-body.heart-and-blood',
    facetId: 'human-body.heart-and-blood.oxygen',
    brief:
      'How blood carries oxygen. Haemoglobin in red blood cells binds oxygen where it is plentiful, in the lungs, and releases it in tissues where it is scarcer, and the oxygen–haemoglobin dissociation curve is S-shaped rather than a straight line. Compare the flat part of the curve, where the lungs load haemoglobin, with the steep part, where tissues unload it, and say that conditions of active tissue, such as exercise, shift the curve so haemoglobin gives up more oxygen. Give no figures from the curve and no numeric thresholds as medical guidance.',
    pages: ['https://en.wikipedia.org/wiki/Oxygen%E2%80%93hemoglobin_dissociation_curve'],
  },
  'action-potential': {
    explanationUnitId: 'human-body-nerves-action-potential-v1',
    assetId: 'fc9863c0-0ea1-47d8-8242-49dac1d401ab',
    systemId: system,
    topicId: 'human-body.nervous-system',
    facetId: 'human-body.nervous-system.signal',
    brief:
      'How a nerve cell sends a signal. A resting neuron holds a voltage across its membrane; when it is pushed past a threshold, ion channels open in turn and a brief electrical spike, an action potential, travels along the cell. Let the reader step through rest, rising, falling and recovery. Do not say nerves carry electricity like a copper wire, and give no medical advice.',
    pages: ['https://en.wikipedia.org/wiki/Action_potential'],
  },
  'synapse-signalling': {
    explanationUnitId: 'human-body-nerves-synapse-v1',
    assetId: '6aa7d57d-85dc-451d-a19c-cd27156b178d',
    systemId: system,
    topicId: 'human-body.nervous-system',
    facetId: 'human-body.nervous-system.synapse',
    brief:
      'How a signal crosses from one nerve cell to the next. At a synapse the sending cell releases chemical messengers, called neurotransmitters, into a tiny gap; they bind to receptors on the next cell, which they can excite or inhibit. Compare an exciting and an inhibiting connection. Do not call any one chemical the happiness chemical, and give no advice about drugs.',
    pages: ['https://en.wikipedia.org/wiki/Synapse'],
  },
  'reflex-arc': {
    explanationUnitId: 'human-body-nerves-reflex-v1',
    assetId: '7abbb071-b217-4352-a01d-ab1d40a31642',
    systemId: system,
    topicId: 'human-body.nervous-system',
    facetId: 'human-body.nervous-system.reflex',
    brief:
      'Why a reflex is faster than a decision. A reflex arc runs from a sensory receptor along a nerve to the spinal cord and straight back to a muscle, so the response does not wait for the brain. Explain what makes it fast, and that the brain receives the input while the reflex is being carried out and analyses it afterwards. Do not say reflexes involve no brain at all or that they are conscious decisions.',
    pages: ['https://en.wikipedia.org/wiki/Reflex_arc'],
  },
  'innate-immunity': {
    explanationUnitId: 'human-body-immune-innate-v1',
    assetId: '6045eacb-8f65-4ecf-98bd-915f6c73c91a',
    systemId: system,
    topicId: 'human-body.immune-system',
    facetId: 'human-body.immune-system.innate',
    brief:
      'The body’s first, fast response to threats. The immune system has layers; the innate layer answers many kinds of threat in much the same way without earlier exposure, through barriers and cells that engulf invaders. Explain what this general defence does well and why it is not enough on its own. Give no advice about treating infections.',
    pages: ['https://en.wikipedia.org/wiki/Immune_system'],
  },
  'adaptive-immunity': {
    explanationUnitId: 'human-body-immune-adaptive-v1',
    assetId: '3e694644-2f27-4a20-9565-2c0a4903da05',
    systemId: system,
    topicId: 'human-body.immune-system',
    facetId: 'human-body.immune-system.adaptive',
    brief:
      'How the immune system learns a specific threat. White blood cells called lymphocytes recognise particular molecules of an invader, and the system makes a response tailored to that threat, including antibodies from B cells and a cell-mediated response from T cells. Explain recognition, the tailored response and the memory it leaves in plain terms. Do not describe immunity as all or nothing, and give no medical advice.',
    pages: ['https://en.wikipedia.org/wiki/Adaptive_immune_system'],
  },
  'immune-memory': {
    explanationUnitId: 'human-body-immune-memory-v1',
    assetId: '487b2849-52b5-4465-ae8d-49111f99a99f',
    systemId: system,
    topicId: 'human-body.immune-system',
    facetId: 'human-body.immune-system.memory',
    brief:
      'Why a second exposure to a threat is handled faster. After an infection, some T and B cells remain as long-living memory cells, so a later encounter with the same antigen triggers a faster and more robust response than the first. Say that immunological memory is the basis of vaccination, and that immunity to some diseases lasts a lifetime while immunity to many wears off. Give no vaccine schedules and no advice about any specific vaccine.',
    pages: ['https://en.wikipedia.org/wiki/Immunological_memory'],
  },
} as const satisfies SystemRecipes<typeof humanBodySystem>;
