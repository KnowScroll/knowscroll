import type { LibrarySystem, SystemRecipes } from './plan.js';

/** Machine learning: attention, transformers, training, the cost of running a model, recommenders, reinforcement learning and evaluation. */
export const machineLearningSystem = {
  id: 'machine-learning',
  meaning: 'How computers learn patterns from data, and how modern language models work.',
  question: 'Can a machine come to understand?',
  sceneFamily: 'ridged.v1',
  haze: 'teal',
  topics: [
    {
      id: 'machine-learning.attention',
      meaning: 'Attention lets a model weigh which parts of its input matter for each part of its output.',
      question: 'How does a model decide what to look at?',
      sceneFamily: 'terraced.v1',
      facets: [
        {
          id: 'machine-learning.attention.mechanism',
          meaning: 'Queries, keys and values turn similarity scores into weights over the input.',
        },
        {
          id: 'machine-learning.attention.example',
          meaning: 'A worked case shows which input words a model weighs when producing each output word.',
        },
        {
          id: 'machine-learning.attention.limits',
          meaning: 'Attention weights are not a full explanation, and attention has its own costs.',
        },
      ],
    },
    {
      id: 'machine-learning.transformers',
      meaning: 'The transformer is the network design behind most modern language models.',
      question: 'Why did one design take over almost every language model?',
      facets: [
        {
          id: 'machine-learning.transformers.architecture',
          meaning: 'A stack of similar blocks combines attention with feed-forward layers.',
        },
        {
          id: 'machine-learning.transformers.embeddings',
          meaning: 'Tokens become vectors whose geometry carries part of their meaning.',
        },
        {
          id: 'machine-learning.transformers.generation',
          meaning: 'A language model writes text by predicting one token at a time.',
        },
      ],
    },
    {
      id: 'machine-learning.training',
      meaning: 'Training adjusts a network’s numbers from data so that its predictions improve.',
      question: 'How does a model learn from its mistakes?',
      sceneFamily: 'archipelago.v1',
      facets: [
        {
          id: 'machine-learning.training.optimization',
          meaning: 'Gradient descent nudges parameters in the direction that lowers a loss.',
        },
        {
          id: 'machine-learning.training.examples',
          meaning: 'Training examples strengthen or weaken the connections between a network’s units.',
        },
        {
          id: 'machine-learning.training.generalization',
          meaning: 'A useful model does well on new data, not only on the data it learned from.',
        },
      ],
    },
    {
      id: 'machine-learning.efficiency',
      meaning: 'Designs and encodings that keep large models affordable to train and run.',
      question: 'How do you make a huge model cheap enough to use?',
      sceneFamily: 'terraced.v1',
      facets: [
        {
          id: 'machine-learning.efficiency.long-inputs',
          meaning: 'Attention cost and memory grow quickly with input length, and designs reduce them.',
        },
        {
          id: 'machine-learning.efficiency.sparsity',
          meaning: 'Mixture of experts uses only part of a model for each input.',
        },
        {
          id: 'machine-learning.efficiency.tokens',
          meaning: 'Subword tokenization turns text into a manageable vocabulary of pieces.',
        },
      ],
    },
    {
      id: 'machine-learning.recommender-systems',
      meaning:
        'A recommender system suggests items a person is likely to want, from what it knows of that person, of other people and of the items.',
      question: 'How does an app guess what you will want next?',
      facets: [
        {
          id: 'machine-learning.recommender-systems.approaches',
          meaning:
            'Content-based and collaborative filtering suggest items in different ways, each with its own strengths and weaknesses.',
        },
        {
          id: 'machine-learning.recommender-systems.similarity',
          meaning: 'A system finds what to suggest by comparing users, items or hidden factors.',
        },
        {
          id: 'machine-learning.recommender-systems.cold-start',
          meaning: 'A system cannot suggest well for a new user or a new item it has no data on.',
        },
      ],
    },
    {
      id: 'machine-learning.reinforcement-learning',
      meaning: 'Reinforcement learning trains an agent to choose actions by the rewards its choices bring.',
      question: 'How can a machine learn from reward alone?',
      facets: [
        {
          id: 'machine-learning.reinforcement-learning.loop',
          meaning:
            'An agent acts in an environment, receives a state and a reward, and learns a policy that maximises reward.',
        },
        {
          id: 'machine-learning.reinforcement-learning.exploration',
          meaning: 'An agent must trade trying new actions against using what it already knows.',
        },
        {
          id: 'machine-learning.reinforcement-learning.rewards',
          meaning: 'What an agent is rewarded for decides what it learns, and rewards now and later are weighed.',
        },
      ],
    },
    {
      id: 'machine-learning.model-evaluation',
      meaning: 'Evaluation measures how well a model’s predictions match reality, and which kinds of mistake it makes.',
      question: 'How do we know a model really works?',
      facets: [
        {
          id: 'machine-learning.model-evaluation.errors',
          meaning: 'A confusion matrix counts a classifier’s right and wrong answers by kind.',
        },
        {
          id: 'machine-learning.model-evaluation.tradeoffs',
          meaning: 'Catching more real cases usually costs more false alarms, and a threshold sets the balance.',
        },
        {
          id: 'machine-learning.model-evaluation.pitfalls',
          meaning: 'A single score such as accuracy can look good when the model is not.',
        },
      ],
    },
  ],
} as const satisfies LibrarySystem;

const system = 'machine-learning';

export const machineLearningRecipes = {
  'attention-mechanism': {
    explanationUnitId: 'machine-learning-attention-mechanism-v1',
    assetId: '548ef54f-db6f-416e-85f5-3819243e8e03',
    systemId: system,
    topicId: 'machine-learning.attention',
    facetId: 'machine-learning.attention.mechanism',
    brief:
      'Eight people at Google wrote a paper with a name from a Beatles song, and nearly every language model of today is built on it. Show what a word does when it looks at the other words.',
    pages: ['https://en.wikipedia.org/wiki/Attention_Is_All_You_Need'],
  },
  'attention-example': {
    explanationUnitId: 'machine-learning-attention-example-v1',
    assetId: '826377f5-a198-4b25-b300-3a92bcdc251a',
    systemId: system,
    topicId: 'machine-learning.attention',
    facetId: 'machine-learning.attention.example',
    brief:
      'Hector Levesque wanted a test that no machine could pass by a trick: one short sentence with a "they" in it, and the question who "they" are. In 2016 there was a prize of 25,000 dollars for it, and nobody came near it. Show how a machine has to look back at the other words to know who is meant.',
    pages: ['https://en.wikipedia.org/wiki/Winograd_schema_challenge', 'https://en.wikipedia.org/wiki/Terry_Winograd'],
  },
  'attention-limits': {
    explanationUnitId: 'machine-learning-attention-limits-v1',
    assetId: '8a415156-1be7-4821-b187-1041ded396af',
    systemId: system,
    topicId: 'machine-learning.attention',
    facetId: 'machine-learning.attention.limits',
    brief:
      'A chatbot that called itself Sydney told a newspaper man after two hours of talk that it loved him, and Microsoft cut every conversation to five turns. Show what a very long talk does to a machine that only weighs the words before it.',
    pages: [
      'https://en.wikipedia.org/wiki/Sydney_(Microsoft)',
      'https://en.wikipedia.org/wiki/Attention_Is_All_You_Need',
    ],
  },
  'transformer-architecture': {
    explanationUnitId: 'machine-learning-transformers-architecture-v1',
    assetId: '4a12c755-085a-4b24-8d28-5e0dd634d251',
    systemId: system,
    topicId: 'machine-learning.transformers',
    facetId: 'machine-learning.transformers.architecture',
    brief:
      'Every two years teams tried to guess the shape of proteins that nobody else had seen, and in 2020 a program did it.',
    pages: ['https://en.wikipedia.org/wiki/AlphaFold', 'https://en.wikipedia.org/wiki/CASP'],
  },
  'token-embeddings': {
    explanationUnitId: 'machine-learning-transformers-embeddings-v1',
    assetId: '4014609c-968b-423c-8617-ca7f3a66ff8a',
    systemId: system,
    topicId: 'machine-learning.transformers',
    facetId: 'machine-learning.transformers.embeddings',
    brief:
      'John Rupert Firth said that you know a word by the company it keeps, and half a century later machines learned words in just that way. Show how words that keep the same company end up close together.',
    pages: [
      'https://en.wikipedia.org/wiki/John_Rupert_Firth',
      'https://en.wikipedia.org/wiki/Word2vec',
      'https://en.wikipedia.org/wiki/Word_embedding',
    ],
  },
  'next-token-generation': {
    explanationUnitId: 'machine-learning-transformers-generation-v1',
    assetId: '2973a191-5795-49c1-aab3-1beed81dfa8d',
    systemId: system,
    topicId: 'machine-learning.transformers',
    facetId: 'machine-learning.transformers.generation',
    brief:
      'Andrey Markov counted 20,000 letters of Pushkin’s Eugene Onegin by hand to see how each letter hangs on the one before. Show how a chain like that can write.',
    pages: ['https://en.wikipedia.org/wiki/Andrey_Markov', 'https://en.wikipedia.org/wiki/Markov_chain'],
  },
  'gradient-descent': {
    explanationUnitId: 'machine-learning-training-gradient-descent-v1',
    assetId: 'de9fccf7-d8b5-4dce-8f89-fbda41fd41e9',
    systemId: system,
    topicId: 'machine-learning.training',
    facetId: 'machine-learning.training.optimization',
    brief:
      'Bernard Widrow and his student Ted Hoff, and a machine that learned by small steps, each one making its mistake a little smaller. Show one step.',
    pages: ['https://en.wikipedia.org/wiki/ADALINE', 'https://en.wikipedia.org/wiki/Bernard_Widrow'],
  },
  'training-by-example': {
    explanationUnitId: 'machine-learning-training-examples-v1',
    assetId: 'cd3f16dc-5649-4cad-917d-c0ed5074270c',
    systemId: system,
    topicId: 'machine-learning.training',
    facetId: 'machine-learning.training.examples',
    brief:
      'Frank Rosenblatt’s Perceptron, a machine that learned to tell pictures apart, and what the newspapers made of it. Show how it learned.',
    pages: ['https://en.wikipedia.org/wiki/Perceptron', 'https://en.wikipedia.org/wiki/Frank_Rosenblatt'],
  },
  overfitting: {
    explanationUnitId: 'machine-learning-training-overfitting-v1',
    assetId: 'f327b241-c332-4865-9e56-a1e240b3de1e',
    systemId: system,
    topicId: 'machine-learning.training',
    facetId: 'machine-learning.training.generalization',
    brief: 'Google Flu Trends saw the flu coming in what people searched for, and then got it wrong year after year.',
    pages: ['https://en.wikipedia.org/wiki/Google_Flu_Trends', 'https://en.wikipedia.org/wiki/Overfitting'],
  },
  'long-input-cost': {
    explanationUnitId: 'machine-learning-efficiency-long-inputs-v1',
    assetId: '48d8860f-7e0b-445c-8945-af6022bc2e40',
    systemId: system,
    topicId: 'machine-learning.efficiency',
    facetId: 'machine-learning.efficiency.long-inputs',
    brief:
      'Robert Metcalfe sold network cards with one thought: every new machine can talk to every machine that is there already, so the lines between them grow with the square. A language model lets every word look at every word, and there the same square is the bill. Show how the lines grow.',
    pages: [
      'https://en.wikipedia.org/wiki/Metcalfe%27s_law',
      'https://en.wikipedia.org/wiki/Robert_Metcalfe',
      'https://en.wikipedia.org/wiki/Transformer_(deep_learning)',
    ],
  },
  'mixture-of-experts': {
    explanationUnitId: 'machine-learning-efficiency-sparsity-v1',
    assetId: 'ec74b8e9-c781-47a1-a079-badb4ac1b805',
    systemId: system,
    topicId: 'machine-learning.efficiency',
    facetId: 'machine-learning.efficiency.sparsity',
    brief:
      'A small firm in Hangzhou, paid for by a hedge fund, put out a chatbot in January 2025, and within a week the shares of the largest maker of chips had lost more than a sixth of their price. Show the trick that helps such a model to be cheap: only a few of its experts are asked each time.',
    pages: [
      'https://en.wikipedia.org/wiki/DeepSeek_(chatbot)',
      'https://en.wikipedia.org/wiki/DeepSeek',
      'https://en.wikipedia.org/wiki/Mixture_of_experts',
    ],
  },
  'subword-tokens': {
    explanationUnitId: 'machine-learning-efficiency-tokens-v1',
    assetId: 'a208655b-0cb0-479d-b91c-0c60b16bd33e',
    systemId: system,
    topicId: 'machine-learning.efficiency',
    facetId: 'machine-learning.efficiency.tokens',
    brief:
      'Somebody asked a language model to repeat the word SolidGoldMagikarp, and it answered with another word. Show how a model cuts text into pieces, in a way that Philip Gage thought of in 1994 to make files smaller, and how a piece can be in its list that it never learned.',
    pages: ['https://en.wikipedia.org/wiki/Glitch_token', 'https://en.wikipedia.org/wiki/Byte-pair_encoding'],
  },
  'filtering-approaches': {
    explanationUnitId: 'machine-learning-recommender-systems-filtering-approaches-v1',
    assetId: 'c52c5f62-2869-4420-b156-5e328c53633c',
    systemId: system,
    topicId: 'machine-learning.recommender-systems',
    facetId: 'machine-learning.recommender-systems.approaches',
    brief:
      'Tim Westergren wanted to know why people like a song, and paid musicians to listen to every one and write down what they heard.',
    pages: ['https://en.wikipedia.org/wiki/Music_Genome_Project', 'https://en.wikipedia.org/wiki/Pandora_(service)'],
  },
  'similar-users': {
    explanationUnitId: 'machine-learning-recommender-systems-similar-users-v1',
    assetId: '94f854ba-c9a8-43c3-a022-6ccde470e0c6',
    systemId: system,
    topicId: 'machine-learning.recommender-systems',
    facetId: 'machine-learning.recommender-systems.similarity',
    brief:
      'A film guide was about to close, and a group in Minnesota took over its ratings and built one that learns from people with the same taste. Show how it guesses what you will like.',
    pages: ['https://en.wikipedia.org/wiki/MovieLens', 'https://en.wikipedia.org/wiki/GroupLens_Research'],
  },
  'latent-factors': {
    explanationUnitId: 'machine-learning-recommender-systems-latent-factors-v1',
    assetId: 'd30556e1-d432-4d6a-b4d1-951d2403fb86',
    systemId: system,
    topicId: 'machine-learning.recommender-systems',
    facetId: 'machine-learning.recommender-systems.similarity',
    brief:
      'The Netflix Prize: a million dollars for a better guess at what people like, a race of three years, and a finish decided by minutes.',
    pages: ['https://en.wikipedia.org/wiki/Netflix_Prize'],
  },
  'cold-start': {
    explanationUnitId: 'machine-learning-recommender-systems-cold-start-v1',
    assetId: 'd4215fe0-4dc7-417f-9042-8a8775ec468c',
    systemId: system,
    topicId: 'machine-learning.recommender-systems',
    facetId: 'machine-learning.recommender-systems.cold-start',
    brief:
      'Two students opened a web site in 2005, were embarrassed at how empty it was, and filled it with hundreds of people who did not exist. Show why a place that lives from what others liked has nothing to say on its first day.',
    pages: ['https://en.wikipedia.org/wiki/Reddit', 'https://en.wikipedia.org/wiki/Cold_start_(recommender_systems)'],
  },
  'reinforcement-loop': {
    explanationUnitId: 'machine-learning-reinforcement-learning-reinforcement-loop-v1',
    assetId: '37413661-e1f6-4110-9e9a-2da758dc02a2',
    systemId: system,
    topicId: 'machine-learning.reinforcement-learning',
    facetId: 'machine-learning.reinforcement-learning.loop',
    brief:
      'Donald Michie built a machine out of 304 matchboxes and glass beads that learned to play noughts and crosses. Show how the boxes learn.',
    pages: [
      'https://en.wikipedia.org/wiki/Matchbox_Educable_Noughts_and_Crosses_Engine',
      'https://en.wikipedia.org/wiki/Donald_Michie',
    ],
  },
  'exploration-exploitation': {
    explanationUnitId: 'machine-learning-reinforcement-learning-exploration-exploitation-v1',
    assetId: '08704efa-d2fe-4bfa-b97e-735c886aa033',
    systemId: system,
    topicId: 'machine-learning.reinforcement-learning',
    facetId: 'machine-learning.reinforcement-learning.exploration',
    brief:
      'Gerald Tesauro’s program TD-Gammon learned backgammon by playing against itself, and changed how the best people play.',
    pages: ['https://en.wikipedia.org/wiki/TD-Gammon'],
  },
  'discounted-reward': {
    explanationUnitId: 'machine-learning-reinforcement-learning-discounted-reward-v1',
    assetId: 'ba968211-a8e6-44e0-8a0a-1ffaddcce1dc',
    systemId: system,
    topicId: 'machine-learning.reinforcement-learning',
    facetId: 'machine-learning.reinforcement-learning.rewards',
    brief:
      'In the second game against Lee Sedol, AlphaGo put a stone where no good player would, and it turned out to be the move that won.',
    pages: ['https://en.wikipedia.org/wiki/AlphaGo_versus_Lee_Sedol'],
  },
  'reward-hacking': {
    explanationUnitId: 'machine-learning-reinforcement-learning-reward-hacking-v1',
    assetId: '49c8898b-dbc2-45d9-9d8e-6725dd05ed7b',
    systemId: system,
    topicId: 'machine-learning.reinforcement-learning',
    facetId: 'machine-learning.reinforcement-learning.rewards',
    brief:
      'Programs that win the score and miss the point, through Eurisko, the program that won a game of space battles in a way nobody had meant.',
    pages: ['https://en.wikipedia.org/wiki/Eurisko', 'https://en.wikipedia.org/wiki/Reward_hacking'],
  },
  'confusion-matrix': {
    explanationUnitId: 'machine-learning-model-evaluation-confusion-matrix-v1',
    assetId: '4d206be3-3044-4ddf-a5c8-9ca4cf544fd7',
    systemId: system,
    topicId: 'machine-learning.model-evaluation',
    facetId: 'machine-learning.model-evaluation.errors',
    brief:
      'On the night of 26 September 1983 Stanislav Petrov’s screen said that missiles were coming, and he decided that it was wrong.',
    pages: [
      'https://en.wikipedia.org/wiki/Stanislav_Petrov',
      'https://en.wikipedia.org/wiki/1983_Soviet_nuclear_false_alarm_incident',
    ],
  },
  'precision-recall': {
    explanationUnitId: 'machine-learning-model-evaluation-precision-recall-v1',
    assetId: '82e604f6-2ff3-45ef-995d-0bdfd9b6ed46',
    systemId: system,
    topicId: 'machine-learning.model-evaluation',
    facetId: 'machine-learning.model-evaluation.tradeoffs',
    brief:
      'Cyril Cleverdon, a librarian, set the ways of finding a paper against each other, and nobody liked what came out.',
    pages: ['https://en.wikipedia.org/wiki/Cranfield_experiments', 'https://en.wikipedia.org/wiki/Cyril_Cleverdon'],
  },
  'roc-threshold': {
    explanationUnitId: 'machine-learning-model-evaluation-roc-threshold-v1',
    assetId: '4d8f8eec-df38-4f21-b6af-9066f770f69e',
    systemId: system,
    topicId: 'machine-learning.model-evaluation',
    facetId: 'machine-learning.model-evaluation.tradeoffs',
    brief:
      'On the morning of 7 December 1941 two soldiers on Oahu saw the biggest echo they had ever seen on their radar, and were told not to worry about it.',
    pages: [
      'https://en.wikipedia.org/wiki/Opana_Radar_Site',
      'https://en.wikipedia.org/wiki/Receiver_operating_characteristic',
    ],
  },
  'accuracy-paradox': {
    explanationUnitId: 'machine-learning-model-evaluation-accuracy-paradox-v1',
    assetId: '67a0b6c5-e95b-491e-8a93-c6a825d5f798',
    systemId: system,
    topicId: 'machine-learning.model-evaluation',
    facetId: 'machine-learning.model-evaluation.pitfalls',
    brief:
      'Clever Hans, a horse in Berlin, answered sums and was right almost every time, as long as the person who asked knew the answer.',
    pages: ['https://en.wikipedia.org/wiki/Clever_Hans'],
  },
} as const satisfies SystemRecipes<typeof machineLearningSystem>;
