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
    interactive: false,
    interactiveKind: null,
    brief:
      'How a pump bottle lifts liquid soap up a tube and out into your hand. Pressing the top moves a piston against a spring, a small ball lets the soap come up from the tube, and the ball then drops back so the soap cannot run down again. Go through one press and one release in order, and name the ball as a one-way valve. Do not give pressures, volumes per press or the workings of foam and sensor dispensers.',
    pages: ['https://en.wikipedia.org/wiki/Soap_dispenser', 'https://en.wikipedia.org/wiki/Check_valve'],
    scrollV3: {
      shape: 'mechanism',
      sections: [
        'The parts: a tube down into the soap, a housing with a spring and a piston, and a ball',
        'One press and one release: the piston moves, the spring returns it and soap is drawn up the tube',
        'The ball is a one-way valve: it lets soap in and stops it running back',
      ],
      pictures: [
        {
          kind: 'flow',
          purpose:
            'One press and release in order: press the top and the piston moves against the spring; the ball lifts and soap comes up the tube into the housing; release and the spring returns the piston and the top; the ball settles back and stops the soap running down again. Four steps.',
        },
        {
          kind: 'statement',
          purpose:
            'A short labelled list of three parts: the dip tube lifts soap from the foot of the bottle to the housing; the spring and piston move the soap; the ball is a one-way valve that lets liquid pass in one direction only.',
        },
      ],
      misconception: { kind: 'none' },
    },
  },
  'retractable-pen': {
    explanationUnitId: 'how-things-work-everyday-mechanisms-retractable-pen-v1',
    assetId: 'a27e2c7c-d358-4c20-98e2-fc6764c3c38b',
    systemId: system,
    topicId: 'how-things-work.everyday-mechanisms',
    facetId: 'how-things-work.everyday-mechanisms.retractable-pen',
    interactive: false,
    interactiveKind: null,
    brief:
      'How the click of a pen pushes its tip out and pulls it back in. Name the parts the page names: a button, two cams, a guide pin, a spring and the ink cartridge. Explain that the cams give two steady positions, one with the tip in and one with it out, and that each press moves the pen from one to the other. End with what holds the tip out and what brings it back: the pen locks the tip at the bottom of the housing when it comes out, and the spring’s tension pulls the cartridge back in. Leave out the pen’s history and every date: the page credits an 1888 patent to the retractable pen, but that patent is usually described as the first ballpoint pen (#1065). Do not describe how any one brand builds its pen, and keep out the habit of pen clicking.',
    pages: ['https://en.wikipedia.org/wiki/Retractable_pen'],
    scrollV3: {
      shape: 'mechanism',
      sections: [
        'What is inside: a button, two cams, a guide pin, a spring and the ink cartridge',
        'Two steady positions, and each press of the button moves the pen from one to the other',
        'What holds the tip out and what brings it back: the lock at the bottom of the housing and the spring',
      ],
      pictures: [
        {
          kind: 'cycle',
          purpose:
            'The two positions as a ring: the tip is retracted inside the housing; press the button and the cams move the cartridge forward; the tip is extended and held; press again and the spring pulls it back; the tip is retracted again.',
        },
        {
          kind: 'statement',
          purpose:
            'A short labelled list of three: the spring gives the tension that pulls the cartridge back; the cams make a system with two steady positions; the guide pin is typically moulded into the frame.',
        },
      ],
      misconception: { kind: 'none' },
    },
  },
  lockstitch: {
    explanationUnitId: 'how-things-work-everyday-mechanisms-lockstitch-v1',
    assetId: 'c20f6de2-47db-4c13-b8b7-d2eb4369a920',
    systemId: system,
    topicId: 'how-things-work.everyday-mechanisms',
    facetId: 'how-things-work.everyday-mechanisms.lockstitch',
    interactive: false,
    interactiveKind: null,
    brief:
      'How a sewing machine joins cloth with two threads and no knots. Follow one stitch: the needle takes the upper thread through the cloth, a hook catches it below and carries it round the thread on the bobbin, the take-up arm pulls the loop tight, and the feed dogs move the cloth along. Say why it is called a lockstitch and where in the cloth the threads meet. Do not give stitch lengths or speeds, and do not describe any one maker’s machine.',
    pages: ['https://en.wikipedia.org/wiki/Lockstitch'],
    scrollV3: {
      shape: 'mechanism',
      sections: [
        'Two threads: one from the spool on top, one wound on a bobbin below the cloth',
        'One stitch: the needle goes down, the hook catches the upper thread and the take-up arm pulls it tight',
        'The threads lock in the middle of the cloth, held there by the thread tensions',
      ],
      pictures: [
        {
          kind: 'cycle',
          purpose:
            'One stitch as a ring: the needle carries the upper thread down through the cloth; the rotating hook catches it and carries it once around the bobbin thread; the take-up arm pulls the extra thread back up, forming the stitch; the feed dogs move the cloth along one stitch; repeat.',
        },
      ],
      misconception: { kind: 'none' },
    },
  },
  'pumped-storage': {
    explanationUnitId: 'how-things-work-everyday-mechanisms-pumped-storage-v1',
    assetId: '62e98078-19d8-48ae-b30b-437af4db08a0',
    systemId: system,
    topicId: 'how-things-work.everyday-mechanisms',
    facetId: 'how-things-work.everyday-mechanisms.pumped-storage',
    interactive: false,
    interactiveKind: null,
    brief:
      'How a power station can store electricity by lifting water. Two reservoirs stand at different heights: when there is spare power, pumps lift water to the upper one, and when demand is high the water runs down through turbines and makes power again. Say that the plant gets back less energy than it uses, give the range the page states, and say why selling at busy times can still pay. Do not claim that the plant creates energy.',
    pages: ['https://en.wikipedia.org/wiki/Pumped-storage_hydroelectricity'],
    scrollV3: {
      shape: 'mechanism',
      sections: [
        'Two reservoirs at different heights, joined by pipes, with a pump and a turbine between them',
        'Spare power lifts water up; high demand lets it fall back through the turbines',
        'Some energy is lost each round, yet selling power at busy times makes the plant worth running',
      ],
      pictures: [
        {
          kind: 'cycle',
          purpose:
            'The daily round as a ring: at times of low demand, spare electricity runs the pumps; water is lifted to the upper reservoir and stored there; at times of high demand, the water is released down through the turbines; electricity goes to the grid and the lower reservoir fills again.',
        },
        {
          kind: 'statement',
          purpose:
            'A short labelled list of three: the energy is stored as the height of the water; a plant gets back 70% to 80% of the energy it uses; one reversible machine can act as both pump and turbine.',
        },
      ],
      misconception: { kind: 'none' },
    },
  },
  arches: {
    explanationUnitId: 'how-things-work-forces-at-work-arches-v1',
    assetId: '388e9e9a-13e2-42cb-a6f3-23bee0c8201e',
    systemId: system,
    topicId: 'how-things-work.forces-at-work',
    facetId: 'how-things-work.forces-at-work.arches',
    interactive: false,
    interactiveKind: null,
    brief:
      'How a stone arch carries a load that a flat beam of the same stone could not. The wedge-shaped blocks press against each other, so most of the load goes along the curve as a push and sideways at the ends, where heavy supports or neighbouring arches hold it. Then say what centring is: a temporary frame that holds the blocks in place until the top block goes in. Do not give spans, weights or dates beyond what the pages state.',
    pages: ['https://en.wikipedia.org/wiki/Arch', 'https://en.wikipedia.org/wiki/Centring'],
    scrollV3: {
      shape: 'mechanism',
      sections: [
        'Why an arch works: wedge-shaped blocks pressed together, mostly in compression',
        'Where the load goes: down and sideways, so the ends need heavy supports or neighbouring arches',
        'Building one: a temporary frame holds the blocks until the top block is in',
      ],
      pictures: [
        {
          kind: 'flow',
          purpose:
            'How a masonry arch is built, in order: a temporary frame, the centring, is set up; the wedge-shaped blocks are laid on it; the top block, the keystone, is inserted and only then does the arch have strength; the frame is removed.',
        },
        {
          kind: 'statement',
          purpose:
            'A short labelled list of three parts: the keystone is the top block; a voussoir is a wedge-shaped block of the curve; the impost is the block at the base where the arch begins to curve.',
        },
      ],
      misconception: { kind: 'none' },
    },
  },
  'apparent-weight': {
    explanationUnitId: 'how-things-work-forces-at-work-apparent-weight-v1',
    assetId: 'adbb545d-f383-45f1-9458-8e3bd86c16fc',
    systemId: system,
    topicId: 'how-things-work.forces-at-work',
    facetId: 'how-things-work.forces-at-work.apparent-weight',
    interactive: false,
    interactiveKind: null,
    brief:
      'Why you feel heavier when a lift starts to rise. Your weight, the pull of gravity on you, does not change; what changes is the force between you and the floor, which is what a scale shows and what the page calls apparent weight. Say what apparent weight means, and use the astronaut in low orbit, who feels weightless while gravity there is almost as strong as on the ground. Do not give lift speeds or any reading in kilograms.',
    pages: ['https://en.wikipedia.org/wiki/Apparent_weight'],
    scrollV3: {
      shape: 'argument',
      sections: [
        'Weight is the pull of gravity; apparent weight is the force you press on what you stand on',
        'When a lift starts to rise you press harder on the floor, so a scale reads more',
        'An astronaut in low orbit feels weightless, yet gravity there is almost as strong as on the ground',
      ],
      pictures: [
        {
          kind: 'statement',
          purpose:
            'A short labelled list of three: weight is the size of the force of gravity on an object; apparent weight is how hard a body presses on the thing it rests on; the two differ whenever gravity is not balanced by an equal and opposite contact force.',
        },
      ],
      misconception: { kind: 'none' },
    },
  },
  'floating-ice': {
    explanationUnitId: 'how-things-work-forces-at-work-floating-ice-v1',
    assetId: '966bdd53-2bcc-4e45-b5b1-ef48d0970a91',
    systemId: system,
    topicId: 'how-things-work.forces-at-work',
    facetId: 'how-things-work.forces-at-work.floating-ice',
    interactive: false,
    interactiveKind: null,
    brief:
      'Why most of an iceberg is out of sight. Ice is a little less dense than seawater, so it floats, and Archimedes’s principle of buoyancy fixes how much of it shows above the surface. Give the density of ice and of seawater as the page states them, side by side, and the share of the volume that shows. Do not say how deep any real iceberg goes and do not give figures for any other liquid.',
    pages: ['https://en.wikipedia.org/wiki/Iceberg'],
    scrollV3: {
      shape: 'argument',
      sections: [
        'An iceberg is freshwater ice that broke off a glacier or ice shelf and floats freely',
        'Ice is a little less dense than seawater, so it floats',
        'Buoyancy sets the split: about one-tenth of the volume shows above the water',
      ],
      pictures: [
        {
          kind: 'flow',
          purpose:
            'The reasoning in order: the density of pure ice is a little lower than that of seawater; so the ice floats; the principle of buoyancy sets how much of it sits below the surface; typically about one-tenth of the volume is above the water.',
        },
        {
          kind: 'statement',
          purpose:
            'A short labelled list of two densities side by side: pure ice, about 920 kilograms per cubic metre; seawater, about 1,025 kilograms per cubic metre.',
        },
      ],
      misconception: { kind: 'none' },
    },
  },
  'angle-of-repose': {
    explanationUnitId: 'how-things-work-forces-at-work-angle-of-repose-v1',
    assetId: '5a7811d0-4a12-447c-9d0d-0ac866213e9f',
    systemId: system,
    topicId: 'how-things-work.forces-at-work',
    facetId: 'how-things-work.forces-at-work.angle-of-repose',
    interactive: false,
    interactiveKind: null,
    brief:
      'Why a pile of sand stops at one steepness and slides beyond it. The angle of repose is the steepest slope at which loose grains can stay piled without slumping, and at that angle the surface is on the verge of sliding. Say what changes it: the shape and roughness of the grains, and a little water between them. Say where it is used: judging whether a slope or stockpile may collapse, and avalanche danger. Give no angle for any material.',
    pages: ['https://en.wikipedia.org/wiki/Angle_of_repose'],
    scrollV3: {
      shape: 'mechanism',
      sections: [
        'A poured pile forms a cone, and its slope has a steepest angle: the angle of repose',
        'Rough, interlocking grains hold a steeper pile than smooth, rounded ones',
        'Past that angle the slope slides, which is why engineers and mountaineers use it',
      ],
      pictures: [
        {
          kind: 'grid',
          purpose:
            'A comparison of two kinds of sand: rows rough, interlocking grains and smooth, rounded grains; columns how steep a pile they can hold and why. Rough grains: a steeper pile, because the grains interlock. Smooth grains: a flatter pile, because the grains cannot be piled as steeply.',
        },
        {
          kind: 'statement',
          purpose:
            'A short labelled list of three uses: judging whether a stockpile or gravel bank may collapse; designing a hopper or silo for loose material; judging avalanche danger on a mountain slope.',
        },
      ],
      misconception: { kind: 'none' },
    },
  },
  'regular-polygons': {
    explanationUnitId: 'how-things-work-shapes-and-distances-regular-polygons-v1',
    assetId: 'b606561e-21bb-42eb-aee8-779a065c3cc0',
    systemId: system,
    topicId: 'how-things-work.shapes-and-distances',
    facetId: 'how-things-work.shapes-and-distances.regular-polygons',
    interactive: false,
    interactiveKind: null,
    brief:
      'What makes a polygon regular, and what happens as sides are added one at a time. A regular polygon has equal sides and equal angles, all its corners lie on one circle, and the turns at its corners always add up to one full turn. Show that more sides bring the inside angle ever closer to a straight line and the shape ever closer to a circle, without reaching it, using the figure the page gives for 10,000 sides. Do not say that a circle is a polygon with infinitely many sides.',
    pages: ['https://en.wikipedia.org/wiki/Regular_polygon'],
    scrollV3: {
      shape: 'argument',
      sections: [
        'Regular means equal sides and equal angles, and all the corners lie on one circle',
        'The turns at the corners add up to one full turn, whatever the number of sides',
        'More sides bring the shape close to a circle, but it never becomes one',
      ],
      pictures: [
        {
          kind: 'flow',
          purpose:
            'What adding sides does, in order: add one side and each corner turn gets smaller, because the turns still add up to one full turn; the inside angle gets closer to a straight line; the shape gets closer to a circle; a polygon with 10,000 sides has an inside angle of 179.964°, still not a straight line.',
        },
        {
          kind: 'statement',
          purpose:
            'A short labelled list of three: all sides are equal; all angles are equal; all corners lie on one common circle.',
        },
      ],
      misconception: { kind: 'none' },
    },
  },
  longitude: {
    explanationUnitId: 'how-things-work-shapes-and-distances-longitude-v1',
    assetId: '9106ffbd-9056-4981-a933-2f83d15ddd2c',
    systemId: system,
    topicId: 'how-things-work.shapes-and-distances',
    facetId: 'how-things-work.shapes-and-distances.longitude',
    interactive: false,
    interactiveKind: null,
    brief:
      'Why lines of longitude meet at the poles, and what they measure. Each line of longitude, a meridian, is a half circle running from pole to pole through all the places with the same longitude, so every one of them ends at the two poles. Longitude is an angle east or west of the prime meridian, and because the Earth turns, 15 degrees of it is one hour of local time. Do not say the lines are parallel, and leave out the history of ship clocks.',
    pages: ['https://en.wikipedia.org/wiki/Longitude'],
    scrollV3: {
      shape: 'mechanism',
      sections: [
        'Longitude is an angle east or west of the prime meridian, which marks 0°',
        'Each line of longitude is a half circle from pole to pole, so all of them meet at the poles',
        'Because the Earth turns, 15° of longitude is one hour of local time',
      ],
      pictures: [
        {
          kind: 'flow',
          purpose:
            'How time gives longitude, in order: the Earth turns, so local time differs from place to place; a difference of 15° of longitude is one hour of local time; compare local time with a time known for a place of known longitude; the difference in time gives the difference in longitude.',
        },
        {
          kind: 'statement',
          purpose:
            'A short labelled list of three: the prime meridian is 0° longitude; places east of it have positive longitudes and places west of it negative ones; every meridian runs from pole to pole.',
        },
      ],
      misconception: { kind: 'none' },
    },
  },
  'earth-moon-distance': {
    explanationUnitId: 'how-things-work-shapes-and-distances-earth-moon-distance-v1',
    assetId: '88f23efb-3312-4d04-8f9f-34ae6cd0b989',
    systemId: system,
    topicId: 'how-things-work.shapes-and-distances',
    facetId: 'how-things-work.shapes-and-distances.earth-moon-distance',
    interactive: false,
    interactiveKind: null,
    brief:
      'How far away the Moon is and how that is known to within millimetres. The average distance is about 384,399 km, roughly 30 times Earth’s diameter, and it changes through the month because the orbit is not a circle. Explain the method: laser light is sent from Earth to mirrors left on the Moon and the time it takes to return is measured. Say that the Moon is moving away by a few centimetres a year. Do not call the distance fixed.',
    pages: ['https://en.wikipedia.org/wiki/Lunar_distance'],
    scrollV3: {
      shape: 'argument',
      sections: [
        'The average distance is about 384,399 km, roughly 30 times Earth’s diameter',
        'It changes through the month, by more than 30,000 km from the mean',
        'Timing laser light sent to mirrors on the Moon gives the distance to within millimetres',
      ],
      pictures: [
        {
          kind: 'flow',
          purpose:
            'How the distance is measured, in order: a laser on Earth sends light to a reflector placed on the Moon; the light is reflected back; the time of the round trip is measured; the distance follows from that time.',
        },
        {
          kind: 'statement',
          purpose:
            'A short labelled list of three: the average distance is about 384,399 km, roughly 1.3 light-seconds; the actual distance changes with the Moon’s orbit; the Moon is moving away at about 3.8 cm a year.',
        },
      ],
      misconception: { kind: 'none' },
    },
  },
} as const satisfies SystemRecipes<typeof howThingsWorkSystem>;
