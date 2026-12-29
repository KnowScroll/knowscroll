import type { LibrarySystem, SystemRecipes } from './plan.js';

/**
 * How things work (#1065, D-518): everyday machines, structures and measurements, explained step by step. It names no
 * `sceneFamily` and no `haze`, so both are assigned from its id when the catalogue imports it (D-419).
 * Recipes name no figure a research page does not state.
 */
export const howThingsWorkSystem = {
  id: 'how-things-work',
  meaning: 'How everyday machines, structures and measurements work, step by step.',
  topics: [
    {
      id: 'how-things-work.everyday-mechanisms',
      meaning: 'Small machines in daily life, and the one trick inside each that makes it work.',
      facets: [
        {
          id: 'how-things-work.everyday-mechanisms.soap-pump',
          meaning: 'A pump bottle lifts liquid up a tube and a one-way valve stops it running back.',
        },
        {
          id: 'how-things-work.everyday-mechanisms.retractable-pen',
          meaning: 'A click pen uses cams and a spring to hold its tip in or out.',
        },
        {
          id: 'how-things-work.everyday-mechanisms.lockstitch',
          meaning: 'A sewing machine joins an upper and a lower thread inside the cloth.',
        },
        {
          id: 'how-things-work.everyday-mechanisms.pumped-storage',
          meaning: 'A power station stores spare electricity by lifting water and gets it back by letting it fall.',
        },
      ],
    },
    {
      id: 'how-things-work.forces-at-work',
      meaning: 'Everyday things that stay up, float, feel heavy or slide, explained by the forces on them.',
      facets: [
        {
          id: 'how-things-work.forces-at-work.arches',
          meaning: 'A curved row of blocks carries a load by pressing together, and needs a frame while it is built.',
        },
        {
          id: 'how-things-work.forces-at-work.apparent-weight',
          meaning: 'What a scale shows can change while gravity on you stays the same.',
        },
        {
          id: 'how-things-work.forces-at-work.floating-ice',
          meaning: 'Ice floats because it is less dense than water, which sets how much of it is hidden.',
        },
        {
          id: 'how-things-work.forces-at-work.angle-of-repose',
          meaning: 'A pile of loose grains can be only so steep before it slides.',
        },
      ],
    },
    {
      id: 'how-things-work.shapes-and-distances',
      meaning: 'How shapes, angles and measured distances describe the world.',
      facets: [
        {
          id: 'how-things-work.shapes-and-distances.regular-polygons',
          meaning: 'Equal sides and equal angles, and what happens as the number of sides grows.',
        },
        {
          id: 'how-things-work.shapes-and-distances.longitude',
          meaning: 'Lines of longitude are angles around the Earth, and they are tied to the time of day.',
        },
        {
          id: 'how-things-work.shapes-and-distances.earth-moon-distance',
          meaning: 'How far the Moon is, how that is measured, and that it changes.',
        },
      ],
    },
  ],
} as const satisfies LibrarySystem;

const system = 'how-things-work';

export const howThingsWorkRecipes = {
  'soap-pump': {
    explanationUnitId: 'how-things-work-everyday-mechanisms-soap-pump-v1',
    assetId: 'f643e2d4-57eb-4952-8c84-cf168d3fcb81',
    systemId: system,
    topicId: 'how-things-work.everyday-mechanisms',
    facetId: 'how-things-work.everyday-mechanisms.soap-pump',
    brief:
      'How a pump bottle lifts liquid soap up a tube and out into your hand. Pressing the top moves a piston against a spring, a small ball lets the soap come up from the tube, and the ball then drops back so the soap cannot run down again. Go through one press and one release in order, and name the ball as a one-way valve. Do not give pressures, volumes per press or the workings of foam and sensor dispensers.',
    pages: ['https://en.wikipedia.org/wiki/Soap_dispenser', 'https://en.wikipedia.org/wiki/Check_valve'],
  },
  'retractable-pen': {
    explanationUnitId: 'how-things-work-everyday-mechanisms-retractable-pen-v1',
    assetId: 'a27e2c7c-d358-4c20-98e2-fc6764c3c38b',
    systemId: system,
    topicId: 'how-things-work.everyday-mechanisms',
    facetId: 'how-things-work.everyday-mechanisms.retractable-pen',
    brief:
      'How the click of a pen pushes its tip out and pulls it back in. Name the parts the page names: a button, two cams, a guide pin, a spring and the ink cartridge. Explain that the cams give two steady positions, one with the tip in and one with it out, and that each press moves the pen from one to the other. End with what holds the tip out and what brings it back: the pen locks the tip at the bottom of the housing when it comes out, and the spring’s tension pulls the cartridge back in. Leave out the pen’s history and every date. Do not describe how any one brand builds its pen, and keep out the habit of pen clicking.',
    pages: ['https://en.wikipedia.org/wiki/Retractable_pen'],
  },
  lockstitch: {
    explanationUnitId: 'how-things-work-everyday-mechanisms-lockstitch-v1',
    assetId: 'c20f6de2-47db-4c13-b8b7-d2eb4369a920',
    systemId: system,
    topicId: 'how-things-work.everyday-mechanisms',
    facetId: 'how-things-work.everyday-mechanisms.lockstitch',
    brief:
      'How a sewing machine joins cloth with two threads and no knots. Follow one stitch: the needle takes the upper thread through the cloth, a hook catches it below and carries it round the thread on the bobbin, the take-up arm pulls the loop tight, and the feed dogs move the cloth along. Say why it is called a lockstitch and where in the cloth the threads meet. Do not give stitch lengths or speeds, and do not describe any one maker’s machine.',
    pages: ['https://en.wikipedia.org/wiki/Lockstitch'],
  },
  'pumped-storage': {
    explanationUnitId: 'how-things-work-everyday-mechanisms-pumped-storage-v1',
    assetId: '62e98078-19d8-48ae-b30b-437af4db08a0',
    systemId: system,
    topicId: 'how-things-work.everyday-mechanisms',
    facetId: 'how-things-work.everyday-mechanisms.pumped-storage',
    brief:
      'How a power station can store electricity by lifting water. Two reservoirs stand at different heights: when there is spare power, pumps lift water to the upper one, and when demand is high the water runs down through turbines and makes power again. Say that the plant gets back less energy than it uses, give the range the page states, and say why selling at busy times can still pay. Do not claim that the plant creates energy.',
    pages: ['https://en.wikipedia.org/wiki/Pumped-storage_hydroelectricity'],
  },
  arches: {
    explanationUnitId: 'how-things-work-forces-at-work-arches-v1',
    assetId: '388e9e9a-13e2-42cb-a6f3-23bee0c8201e',
    systemId: system,
    topicId: 'how-things-work.forces-at-work',
    facetId: 'how-things-work.forces-at-work.arches',
    brief:
      'How a stone arch carries a load that a flat beam of the same stone could not. The wedge-shaped blocks press against each other, so most of the load goes along the curve as a push and sideways at the ends, where heavy supports or neighbouring arches hold it. Then say what centring is: a temporary frame that holds the blocks in place until the top block goes in. Do not give spans, weights or dates beyond what the pages state.',
    pages: ['https://en.wikipedia.org/wiki/Arch', 'https://en.wikipedia.org/wiki/Centring'],
  },
  'apparent-weight': {
    explanationUnitId: 'how-things-work-forces-at-work-apparent-weight-v1',
    assetId: 'adbb545d-f383-45f1-9458-8e3bd86c16fc',
    systemId: system,
    topicId: 'how-things-work.forces-at-work',
    facetId: 'how-things-work.forces-at-work.apparent-weight',
    brief:
      'Why you feel heavier when a lift starts to rise. Your weight, the pull of gravity on you, does not change; what changes is the force between you and the floor, which is what a scale shows and what the page calls apparent weight. Say what apparent weight means, and use the astronaut in low orbit, who feels weightless while gravity there is almost as strong as on the ground. Do not give lift speeds or any reading in kilograms.',
    pages: ['https://en.wikipedia.org/wiki/Apparent_weight'],
  },
  'floating-ice': {
    explanationUnitId: 'how-things-work-forces-at-work-floating-ice-v1',
    assetId: '966bdd53-2bcc-4e45-b5b1-ef48d0970a91',
    systemId: system,
    topicId: 'how-things-work.forces-at-work',
    facetId: 'how-things-work.forces-at-work.floating-ice',
    brief:
      'Why most of an iceberg is out of sight. Ice is a little less dense than seawater, so it floats, and Archimedes’s principle of buoyancy fixes how much of it shows above the surface. Give the density of ice and of seawater as the page states them, side by side, and the share of the volume that shows. Do not say how deep any real iceberg goes and do not give figures for any other liquid.',
    pages: ['https://en.wikipedia.org/wiki/Iceberg'],
  },
  'angle-of-repose': {
    explanationUnitId: 'how-things-work-forces-at-work-angle-of-repose-v1',
    assetId: '5a7811d0-4a12-447c-9d0d-0ac866213e9f',
    systemId: system,
    topicId: 'how-things-work.forces-at-work',
    facetId: 'how-things-work.forces-at-work.angle-of-repose',
    brief:
      'Why a pile of sand stops at one steepness and slides beyond it. The angle of repose is the steepest slope at which loose grains can stay piled without slumping, and at that angle the surface is on the verge of sliding. Say what changes it: the shape and roughness of the grains, and a little water between them. Say where it is used: judging whether a slope or stockpile may collapse, and avalanche danger. Give no angle for any material.',
    pages: ['https://en.wikipedia.org/wiki/Angle_of_repose'],
  },
  'regular-polygons': {
    explanationUnitId: 'how-things-work-shapes-and-distances-regular-polygons-v1',
    assetId: 'b606561e-21bb-42eb-aee8-779a065c3cc0',
    systemId: system,
    topicId: 'how-things-work.shapes-and-distances',
    facetId: 'how-things-work.shapes-and-distances.regular-polygons',
    brief:
      'What makes a polygon regular, and what happens as sides are added one at a time. A regular polygon has equal sides and equal angles, all its corners lie on one circle, and the turns at its corners always add up to one full turn. Show that more sides bring the inside angle ever closer to a straight line and the shape ever closer to a circle, without reaching it, using the figure the page gives for 10,000 sides. Do not say that a circle is a polygon with infinitely many sides.',
    pages: ['https://en.wikipedia.org/wiki/Regular_polygon'],
  },
  longitude: {
    explanationUnitId: 'how-things-work-shapes-and-distances-longitude-v1',
    assetId: '9106ffbd-9056-4981-a933-2f83d15ddd2c',
    systemId: system,
    topicId: 'how-things-work.shapes-and-distances',
    facetId: 'how-things-work.shapes-and-distances.longitude',
    brief:
      'Why lines of longitude meet at the poles, and what they measure. Each line of longitude, a meridian, is a half circle running from pole to pole through all the places with the same longitude, so every one of them ends at the two poles. Longitude is an angle east or west of the prime meridian, and because the Earth turns, 15 degrees of it is one hour of local time. Do not say the lines are parallel, and leave out the history of ship clocks.',
    pages: ['https://en.wikipedia.org/wiki/Longitude'],
  },
  'earth-moon-distance': {
    explanationUnitId: 'how-things-work-shapes-and-distances-earth-moon-distance-v1',
    assetId: '88f23efb-3312-4d04-8f9f-34ae6cd0b989',
    systemId: system,
    topicId: 'how-things-work.shapes-and-distances',
    facetId: 'how-things-work.shapes-and-distances.earth-moon-distance',
    brief:
      'How far away the Moon is and how that is known to within millimetres. The average distance is about 384,399 km, roughly 30 times Earth’s diameter, and it changes through the month because the orbit is not a circle. Explain the method: laser light is sent from Earth to mirrors left on the Moon and the time it takes to return is measured. Say that the Moon is moving away by a few centimetres a year. Do not call the distance fixed.',
    pages: ['https://en.wikipedia.org/wiki/Lunar_distance'],
  },
} as const satisfies SystemRecipes<typeof howThingsWorkSystem>;
