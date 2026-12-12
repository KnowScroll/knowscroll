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
    interactive: true,
    interactiveKind: 'simulation',
    brief:
      'How attention decides what to look at. Each word is given an importance, as a weight, relative to the other words in the sequence; the weights come from a scaled dot-product of queries and keys passed through a softmax, and they weight the value vectors the model passes on. Say this in words, with no made-up numbers. Do not imply that attention works like human attention.',
    pages: ['https://en.wikipedia.org/wiki/Attention_(machine_learning)'],
    scrollV3: {
      shape: 'mechanism',
      sections: [
        'Attention gives each word an importance relative to the other words',
        'A scaled dot-product of queries and keys passes through a softmax to give weights',
        'The weights decide how much of each word’s value is passed on',
      ],
      misconception: { kind: 'none' },
    },
  },
  'attention-example': {
    explanationUnitId: 'machine-learning-attention-example-v1',
    assetId: '826377f5-a198-4b25-b300-3a92bcdc251a',
    systemId: system,
    topicId: 'machine-learning.attention',
    facetId: 'machine-learning.attention.example',
    interactive: true,
    interactiveKind: 'diagram',
    brief:
      'A worked example of attention in translation. An encoder–decoder that squeezes a whole sentence into one fixed-length vector loses detail on long inputs; attention lets the decoder, at each step, score how well every input word’s hidden vector matches its current state, turn the scores into weights with a softmax, and mix the input vectors by those weights into a fresh context vector. Apply it once to the example, “the zone of international control” becoming “la zone de contrôle international”: walk the step that writes “contrôle” after “la zone de”, and note that the French puts the last two words in the other order while every step still scores every English word wherever it stands. Give no weights and do not say which English word any step weighs most, because the passages show none, and do not claim the model understands the sentence as a person does.',
    pages: ['https://en.wikipedia.org/wiki/Seq2seq'],
    scrollV3: {
      shape: 'mechanism',
      sections: [
        'One fixed-size summary of a whole sentence loses detail when the sentence is long',
        "At each step, attention scores every input word against the decoder's state and mixes them by weight",
        'On the example: the step that writes “contrôle” after “la zone de” scores every English word and mixes them',
      ],
      pictures: [
        {
          kind: 'flow',
          purpose:
            "What attention does at each step of the decoder, in order: the encoder turns the source sentence into hidden vectors; at each decoder step an alignment model scores how well each input matches the decoder's state; a softmax turns the scores into attention weights; the weighted sum of the input hidden vectors becomes the context vector; the decoder uses it, with the words it has already written, to produce the next word.",
        },
        {
          kind: 'statement',
          purpose:
            'The example as a list of four items in order, “the zone of”, “international control”, “la zone de” and “contrôle international”, with the second and fourth marked to show that the last two words change order.',
        },
      ],
      misconception: { kind: 'none' },
    },
  },
  'attention-limits': {
    explanationUnitId: 'machine-learning-attention-limits-v1',
    assetId: '8a415156-1be7-4821-b187-1041ded396af',
    systemId: system,
    topicId: 'machine-learning.attention',
    facetId: 'machine-learning.attention.limits',
    interactive: false,
    interactiveKind: null,
    brief:
      'What attention does and what it costs. Attention gives each token a weight relative to the other tokens in a sequence, so a token has direct access to any part of a sentence. Say what the supplied passages state about its limits: without positional encoding it does not see order, a decoder cannot attend to future outputs, and comparing every token with every other makes the computational and memory cost grow quadratically with the sequence length. Do not say attention weights prove reasoning, do not claim they are a full account of why a model gave its answer, and do not say the cost problem is solved.',
    pages: [
      'https://en.wikipedia.org/wiki/Attention_(machine_learning)',
      'https://en.wikipedia.org/wiki/Transformer_(deep_learning)',
    ],
    scrollV3: {
      shape: 'argument',
      sections: [
        'Attention gives each token a weight and direct access to the whole sentence',
        'What it leaves out: order without positional encoding, and no looking ahead when decoding',
        'Comparing every token with every other grows with the square of the length',
      ],
      misconception: { kind: 'none' },
    },
  },
  'transformer-architecture': {
    explanationUnitId: 'machine-learning-transformers-architecture-v1',
    assetId: '4a12c755-085a-4b24-8d28-5e0dd634d251',
    systemId: system,
    topicId: 'machine-learning.transformers',
    facetId: 'machine-learning.transformers.architecture',
    interactive: true,
    interactiveKind: 'diagram',
    brief:
      'How a transformer differs from the recurrent networks before it. Text becomes tokens, each token becomes a vector, and layers of attention let every token take account of the others at once, so that the work can run in parallel instead of one token at a time. Compare the older word-by-word design with the transformer design. Make no claims about any named product’s size or training data.',
    pages: ['https://en.wikipedia.org/wiki/Transformer_(deep_learning)'],
    scrollV3: {
      shape: 'mechanism',
      sections: [
        'Before transformers, recurrent networks read text one token at a time',
        'A transformer lets every token take account of the others at once',
        'That lets the work run in parallel instead of in sequence',
      ],
      pictures: [
        {
          kind: 'grid',
          purpose:
            'A comparison of the older recurrent design and the transformer: rows how tokens are processed, how earlier text is kept for later, and whether training can run in parallel; columns recurrent and transformer. Recurrent: one token at a time, so no parallel operation, and information about earlier text poorly preserved in a fixed-size vector. Transformer: each token is contextualised with the other tokens by attention, and tokens can be processed in parallel during training.',
        },
      ],
      misconception: { kind: 'none' },
    },
  },
  'token-embeddings': {
    explanationUnitId: 'machine-learning-transformers-embeddings-v1',
    assetId: '4014609c-968b-423c-8617-ca7f3a66ff8a',
    systemId: system,
    topicId: 'machine-learning.transformers',
    facetId: 'machine-learning.transformers.embeddings',
    interactive: false,
    interactiveKind: null,
    brief:
      'How words become numbers a model can use. Each word or token is mapped to a list of numbers, called an embedding, learned so that tokens used in similar ways end up close together. Explain what closeness captures and what it misses, such as a word with several senses, which later token-level embeddings address. Do not call the numbers definitions or distance a dictionary of meaning.',
    pages: ['https://en.wikipedia.org/wiki/Word_embedding'],
    scrollV3: {
      shape: 'argument',
      sections: [
        'A model turns each token into a list of numbers called an embedding',
        'Tokens used in similar ways end up close together',
        'What closeness misses: a word with several senses',
      ],
      misconception: { kind: 'none' },
    },
  },
  'next-token-generation': {
    explanationUnitId: 'machine-learning-transformers-generation-v1',
    assetId: '2973a191-5795-49c1-aab3-1beed81dfa8d',
    systemId: system,
    topicId: 'machine-learning.transformers',
    facetId: 'machine-learning.transformers.generation',
    interactive: true,
    interactiveKind: 'sequence',
    brief:
      'How a language model writes text. A generative pre-trained transformer is built from the transformer’s decoder alone and is first trained on a large body of unlabelled text to predict the next token; when it writes, each token it adds can draw only on the tokens before it, because the decoder cannot attend to outputs it has not produced yet. Describe that writing loop once, then say that such a model is afterwards fine-tuned to adapt it to tasks, and that reinforcement learning from human feedback brings its behaviour closer to what people prefer. Do not describe an encoder or a translator, give no probabilities, and make no claim either way about whether the model plans ahead.',
    pages: [
      'https://en.wikipedia.org/wiki/Generative_pre-trained_transformer',
      'https://en.wikipedia.org/wiki/Attention_(machine_learning)',
    ],
    scrollV3: {
      shape: 'mechanism',
      sections: [
        'Pre-training: a decoder-only model learns to predict the next token from unlabelled text',
        'Writing: each new token can draw only on the text before it',
        'Fine-tuning adapts the model to tasks, and feedback from people brings it closer to what they prefer',
      ],
      misconception: { kind: 'none' },
    },
  },
  'gradient-descent': {
    explanationUnitId: 'machine-learning-training-gradient-descent-v1',
    assetId: 'de9fccf7-d8b5-4dce-8f89-fbda41fd41e9',
    systemId: system,
    topicId: 'machine-learning.training',
    facetId: 'machine-learning.training.optimization',
    interactive: true,
    interactiveKind: 'simulation',
    brief:
      'How a model learns by taking small downhill steps. Gradient descent repeatedly steps opposite to the gradient of the function it is minimising, like a walker feeling the slope on a foggy mountain. Say what a step size that is too small and one that is too large do, and that finding a good step size is an important practical problem; give no made-up numbers. Do not claim real training has one smooth valley or always finds the best answer.',
    pages: ['https://en.wikipedia.org/wiki/Gradient_descent'],
    scrollV3: {
      shape: 'mechanism',
      sections: [
        'Learning as walking downhill in a fog',
        'Each step goes against the gradient; the step size sets how far',
        'Too small is slow, too large overshoots; real training is not one valley',
      ],
      pictures: [
        {
          kind: 'cycle',
          purpose:
            'The repeating step: measure the steepness of the slope where you stand; step in the direction opposite the gradient (downhill) for a chosen step size; measure again. Centre: the minimum you are looking for.',
        },
        {
          kind: 'grid',
          purpose:
            'A 2 x 2 of step sizes: rows too small and too large, columns what happens and the word for it. Too small: slows convergence. Too large: overshoot and divergence.',
        },
      ],
      misconception: { kind: 'none' },
    },
  },
  'training-by-example': {
    explanationUnitId: 'machine-learning-training-examples-v1',
    assetId: 'cd3f16dc-5649-4cad-917d-c0ed5074270c',
    systemId: system,
    topicId: 'machine-learning.training',
    facetId: 'machine-learning.training.examples',
    interactive: true,
    interactiveKind: 'sequence',
    brief:
      'How a network learns from examples. A network is made of connected units whose connections carry weights; training shows it many labelled examples, such as images known to show a starfish or a sea urchin, and the weights come to link features such as a ring-textured outline to the right label. Go through one example and show how a weak or misleading association can make a mistake. Do not name the update algorithm unless a supplied passage does, and do not say the network works like a brain.',
    pages: ['https://en.wikipedia.org/wiki/Neural_network_(machine_learning)'],
    scrollV3: {
      shape: 'mechanism',
      sections: [
        'A network is connected units whose connections carry weights',
        'Training on labelled examples links features such as texture to labels',
        'One example: a weak association can give a mistaken answer',
      ],
      pictures: [
        {
          kind: 'grid',
          purpose:
            'A 2 x 2 of what training links together: rows starfish and sea urchin, columns texture and outline.',
        },
        {
          kind: 'flow',
          purpose:
            'How a mistake arises, in order: training includes one ring-textured sea urchin; a weak link forms between ringed texture and sea urchin; a new starfish image is correctly detected; the weak link also gives a weak signal for sea urchin; an oval shell adds another weak signal, which may give a false positive.',
        },
      ],
      misconception: { kind: 'none' },
    },
  },
  overfitting: {
    explanationUnitId: 'machine-learning-training-overfitting-v1',
    assetId: 'f327b241-c332-4865-9e56-a1e240b3de1e',
    systemId: system,
    topicId: 'machine-learning.training',
    facetId: 'machine-learning.training.generalization',
    interactive: true,
    interactiveKind: 'chart',
    brief:
      'Why doing well on training data is not enough. A model that matches its training data too closely, or is trained too long, can fit noise and then do worse on new data, while a model that is too simple underfits; techniques such as cross-validation and regularisation lessen overfitting. Explain in words how a model that is too simple, one that fits too closely and a balance between them differ; use no made-up curves or numbers. Do not imply that bigger models always overfit or that a held-out score guarantees real-world performance.',
    pages: ['https://en.wikipedia.org/wiki/Overfitting'],
    scrollV3: {
      shape: 'argument',
      sections: [
        'Doing well on training data is not enough',
        'Fit the noise, or train too long, and the model does worse on new data',
        'Too simple a model underfits; cross-validation and regularisation help',
      ],
      pictures: [
        {
          kind: 'grid',
          purpose:
            'A 2 x 2 of the two failures: rows underfitting and overfitting, columns what goes wrong and the sign. Underfitting: the model cannot capture the underlying structure of the data, and its predictions are poor. Overfitting: the model matches the training data too closely and extracts noise as if it were structure; performance on training examples still rises while performance on unseen data becomes worse.',
        },
      ],
      misconception: { kind: 'none' },
    },
  },
  'long-input-cost': {
    explanationUnitId: 'machine-learning-efficiency-long-inputs-v1',
    assetId: '48d8860f-7e0b-445c-8945-af6022bc2e40',
    systemId: system,
    topicId: 'machine-learning.efficiency',
    facetId: 'machine-learning.efficiency.long-inputs',
    interactive: true,
    interactiveKind: 'chart',
    brief:
      'Why long inputs are expensive and how designs ease it. Standard self-attention compares every token with every other, so its computation and memory grow with the square of the input length. Researchers have proposed sparse attention and memory-efficient designs that reduce the cost and allow longer context windows. Say that the cost grows with the square of the input length in words, with no made-up numbers. Do not say the cost is eliminated, and name no product or price.',
    pages: ['https://en.wikipedia.org/wiki/Generative_pre-trained_transformer'],
    scrollV3: {
      shape: 'mechanism',
      sections: [
        'Self-attention compares every token with every other token',
        'So computation and memory grow with the square of the input length',
        'Sparse and memory-efficient designs ease the cost but do not remove it',
      ],
      pictures: [
        {
          kind: 'flow',
          purpose:
            'How the cost grows and is eased, in order: the input gets longer; standard self-attention has quadratic complexity in the input length, so computation and memory requirements increase significantly; researchers proposed sparse attention mechanisms and memory-efficient architectures; these reduce computational costs while supporting longer context windows. Name no product.',
        },
      ],
      misconception: { kind: 'none' },
    },
  },
  'mixture-of-experts': {
    explanationUnitId: 'machine-learning-efficiency-sparsity-v1',
    assetId: 'ec74b8e9-c781-47a1-a079-badb4ac1b805',
    systemId: system,
    topicId: 'machine-learning.efficiency',
    facetId: 'machine-learning.efficiency.sparsity',
    interactive: true,
    interactiveKind: 'diagram',
    brief:
      'How a model can be large yet cheap to run. In a mixture of experts several expert networks share a job and a gating function decides how to weight them; in deep learning the key goal is to reduce computing cost, so for each input only a small subset of experts is used. Compare using every expert with using only a small subset of them. Do not claim every large model uses this design.',
    pages: ['https://en.wikipedia.org/wiki/Mixture_of_experts'],
    scrollV3: {
      shape: 'mechanism',
      sections: [
        'Several expert networks share a job; a gating function weights them',
        "In the classic version every expert's output is weighted and summed",
        'In deep learning only the top few experts run, to cut computing cost',
      ],
      pictures: [
        {
          kind: 'grid',
          purpose:
            'A 2 x 2 contrasting classic and deep-learning mixture of experts: rows classic and deep learning, columns how many experts answer and why.',
        },
      ],
      misconception: { kind: 'none' },
    },
  },
  'subword-tokens': {
    explanationUnitId: 'machine-learning-efficiency-tokens-v1',
    assetId: 'a208655b-0cb0-479d-b91c-0c60b16bd33e',
    systemId: system,
    topicId: 'machine-learning.efficiency',
    facetId: 'machine-learning.efficiency.tokens',
    interactive: true,
    interactiveKind: 'sequence',
    brief:
      'How text is cut into tokens. Byte-pair encoding began as a compression method that repeatedly replaces the most common pair of symbols with a new symbol, and a modified form builds the vocabularies of large language models by repeatedly merging common pairs of characters. Go through a few merges on a tiny example. Say what happens to a symbol the vocabulary cannot encode. Do not claim every model tokenizes the same way.',
    pages: ['https://en.wikipedia.org/wiki/Byte_pair_encoding'],
    scrollV3: {
      shape: 'mechanism',
      sections: [
        'Byte-pair encoding began as compression: swap the commonest pair for a symbol',
        "A modified form repeats the merge to build a language model's vocabulary",
        'A symbol the vocabulary cannot encode becomes UNK; byte-level BPE avoids that',
      ],
      pictures: [
        {
          kind: 'flow',
          purpose:
            'Merges on a tiny example, one per step: start with the data aaabdaaabac, whose most frequent pair is aa; replace aa with an unused symbol Z; repeat with the pair ab and replace it with Y; optionally continue by replacing ZY with X; stop when no pair occurs more than once. Do not write out the intermediate strings.',
        },
      ],
      misconception: { kind: 'none' },
    },
  },
  'filtering-approaches': {
    explanationUnitId: 'machine-learning-recommender-systems-filtering-approaches-v1',
    assetId: 'c52c5f62-2869-4420-b156-5e328c53633c',
    systemId: system,
    topicId: 'machine-learning.recommender-systems',
    facetId: 'machine-learning.recommender-systems.approaches',
    interactive: true,
    interactiveKind: 'comparison',
    brief:
      "How a service chooses what to suggest. Collaborative filtering builds a model from a user's past behaviour and from similar decisions of other users, while content-based filtering uses the properties of an item to suggest items with similar properties. Compare them through the two music services the passages describe, Last.fm and Pandora, and say what each needs and where each is limited. Do not claim any system understands what a person wants.",
    pages: ['https://en.wikipedia.org/wiki/Recommender_system'],
    scrollV3: {
      shape: 'mechanism',
      sections: [
        'A recommender system suggests the items most relevant to a particular user',
        "Last.fm compares a listener's habits with other listeners'; Pandora matches the properties of a song",
        'Each has a weakness: Last.fm needs a lot about the user, Pandora stays close to its seed',
      ],
      pictures: [
        {
          kind: 'grid',
          purpose:
            'A comparison of two music services: rows Last.fm and Pandora, columns what it uses, the approach and its limit. Last.fm: “observing what bands and individual tracks the user has listened to on a regular basis and comparing those against the listening behavior of other users”; collaborative filtering; it “requires a large amount of information about a user to make accurate recommendations”. Pandora: “the properties of a song or artist”; a content-based approach; “it can only make recommendations that are similar to the original seed”.',
        },
      ],
      misconception: { kind: 'none' },
    },
  },
  'similar-users': {
    explanationUnitId: 'machine-learning-recommender-systems-similar-users-v1',
    assetId: '94f854ba-c9a8-43c3-a022-6ccde470e0c6',
    systemId: system,
    topicId: 'machine-learning.recommender-systems',
    facetId: 'machine-learning.recommender-systems.similarity',
    interactive: true,
    interactiveKind: 'diagram',
    brief:
      'How collaborative filtering recommends. A user rates items; the system finds the people whose ratings are most similar and recommends what those people rated highly and this user has not rated yet. Contrast the user-based way with the item-based way, which builds an item-item matrix, and say why this beats giving every item one average score. Do not say a recommendation is a prediction of what the user must like.',
    pages: ['https://en.wikipedia.org/wiki/Collaborative_filtering'],
    scrollV3: {
      shape: 'mechanism',
      sections: [
        'People who share opinions on some things are likelier to agree on others',
        "The system matches this user's ratings to other users' and recommends what the similar users rated highly",
        'The item-based way builds an item-item matrix instead of looking for similar users',
      ],
      pictures: [
        {
          kind: 'flow',
          purpose:
            "How a recommendation is made, in order: “A user expresses his or her preferences by rating items”; the system matches this user's ratings against other users' and finds the people with most “similar” tastes; the system recommends items that the similar users have rated highly but not yet being rated by this user.",
        },
        {
          kind: 'grid',
          purpose:
            'A comparison of the two ways: rows user-based and item-based, columns first step and second step. User-based: “Look for users who share the same rating patterns with the active user”, then “Use the ratings from those like-minded users found in step 1 to calculate a prediction for the active user”. Item-based: “Build an item-item matrix determining relationships between pairs of items”, then “Infer the tastes of the current user by examining the matrix”.',
        },
      ],
      misconception: { kind: 'none' },
    },
  },
  'latent-factors': {
    explanationUnitId: 'machine-learning-recommender-systems-latent-factors-v1',
    assetId: 'd30556e1-d432-4d6a-b4d1-951d2403fb86',
    systemId: system,
    topicId: 'machine-learning.recommender-systems',
    facetId: 'machine-learning.recommender-systems.similarity',
    interactive: true,
    interactiveKind: 'diagram',
    brief:
      'How matrix factorization predicts ratings. It splits the table of user-item interactions into the product of two smaller matrices, one with a row for each user and one with a column for each item, and the row or column of a user or an item is its latent factors. Say what one latent factor gives (the most popular items for everyone) and what more factors add, stopping at "quality improves, then decreases". Give no ratings or prediction numbers, since the passages show none readable.',
    pages: ['https://en.wikipedia.org/wiki/Matrix_factorization_(recommender_systems)'],
    scrollV3: {
      shape: 'mechanism',
      sections: [
        'Users and items are placed in a lower dimensional latent space',
        'The ratings table is the product of two smaller matrices: a row for each user, a column for each item',
        'More latent factors give more personalization, until there are too many',
      ],
      pictures: [
        {
          kind: 'flow',
          purpose:
            'How the table is split, in three steps: the user-item interaction matrix; “decomposing the user-item interaction matrix into the product of two lower dimensionality rectangular matrices”, the first with “a row for each user” and the second with “a column for each item”; their product gives the predicted ratings.',
        },
        {
          kind: 'grid',
          purpose:
            'A comparison by number of latent factors: rows one latent factor, more latent factors and too many, columns what it gives. One factor: “equivalent to a most popular or top popular recommender”. More: “will improve personalization”. Too many: “the recommendation quality will decrease”.',
        },
      ],
      misconception: { kind: 'none' },
    },
  },
  'cold-start': {
    explanationUnitId: 'machine-learning-recommender-systems-cold-start-v1',
    assetId: 'd4215fe0-4dc7-417f-9042-8a8775ec468c',
    systemId: system,
    topicId: 'machine-learning.recommender-systems',
    facetId: 'machine-learning.recommender-systems.cold-start',
    interactive: true,
    interactiveKind: 'comparison',
    brief:
      'Why recommenders struggle at the start. The cold start problem is that a system cannot draw any inferences for users or items about which it has not yet gathered enough information, and it comes in three kinds: a new community, a new item and a new user. Say what is missing in each, and name the ways around it that the passages give: pairing collaborative with content-based filtering, offering the most popular items, and asking a new user for preferences. Do not claim any of these removes the problem.',
    pages: ['https://en.wikipedia.org/wiki/Cold_start_(recommender_systems)'],
    scrollV3: {
      shape: 'argument',
      sections: [
        'A system cannot draw inferences about users or items it has gathered too little on',
        'Three cases: a new community, a new item, a new user',
        'Ways around it: pair two methods, offer the most popular items, ask a new user for preferences',
      ],
      pictures: [
        {
          kind: 'grid',
          purpose:
            'The three cases: rows new community, new item and new user, columns what is missing. New community: “almost no users are present”. New item: “no interactions are present”. New user: “has not provided any interaction yet”.',
        },
        {
          kind: 'grid',
          purpose:
            'Ways around it: rows new item, new user (first remedy) and new user (second remedy), columns the remedy. New item: “couple a collaborative filtering recommender, for warm items, with a content-based filtering recommender, for cold-items”. New user: “offer them non-personalized recommendations”, or “ask them to provide some preferences to build an initial user profile”.',
        },
      ],
      misconception: { kind: 'none' },
    },
  },
  'reinforcement-loop': {
    explanationUnitId: 'machine-learning-reinforcement-learning-reinforcement-loop-v1',
    assetId: '37413661-e1f6-4110-9e9a-2da758dc02a2',
    systemId: system,
    topicId: 'machine-learning.reinforcement-learning',
    facetId: 'machine-learning.reinforcement-learning.loop',
    interactive: true,
    interactiveKind: 'diagram',
    brief:
      'How a program learns from rewards instead of labelled examples. An agent acts in an environment: at each time step it receives the current state and a reward, chooses an action, and the environment moves to a new state, and the aim is a policy that maximises the reward that accumulates. Contrast it with supervised and unsupervised learning, which find patterns in labelled and unlabelled data. Do not say the agent understands its goal.',
    pages: ['https://en.wikipedia.org/wiki/Reinforcement_learning'],
    scrollV3: {
      shape: 'mechanism',
      sections: [
        'Reinforcement learning trains an agent through its interactions with an environment, not from labelled data',
        'At each time step the agent gets a state and a reward, chooses an action, and the environment moves to a new state',
        'The aim is a policy that maximises the reward that accumulates, even when a good move scores negative now',
      ],
      pictures: [
        {
          kind: 'cycle',
          purpose:
            'The loop at each time step: “the agent receives the current state and reward”; it “chooses an action from the set of available actions”; “The environment moves to a new state” and the reward “associated with the transition is determined”. Centre: “maximize a reward signal”.',
        },
        {
          kind: 'grid',
          purpose:
            'A comparison of kinds of learning: rows supervised and unsupervised learning, which “discover patterns in labeled and unlabeled data”, and reinforcement learning, which is “training an agent through interactions with its environment”.',
        },
      ],
      misconception: { kind: 'none' },
    },
  },
  'exploration-exploitation': {
    explanationUnitId: 'machine-learning-reinforcement-learning-exploration-exploitation-v1',
    assetId: '08704efa-d2fe-4bfa-b97e-735c886aa033',
    systemId: system,
    topicId: 'machine-learning.reinforcement-learning',
    facetId: 'machine-learning.reinforcement-learning.exploration',
    interactive: true,
    interactiveKind: 'sequence',
    brief:
      'Why a learner cannot simply repeat what has worked. A gambler at a row of slot machines does not know what each pays: playing the machine with the highest expected payoff is exploitation, trying the others to learn about their payoffs is exploration, and the gambler faces the trade-off at every trial. Then follow the train-boarding example, where trying a patient strategy cost more at first and showed a lower overall cost. Give no payoffs or probabilities, and do not say the best balance is known.',
    pages: ['https://en.wikipedia.org/wiki/Multi-armed_bandit', 'https://en.wikipedia.org/wiki/Q-learning'],
    scrollV3: {
      shape: 'mechanism',
      sections: [
        'A gambler at a row of slot machines does not know what any machine pays',
        'Playing the best-known machine is exploitation; trying the others to learn more is exploration',
        'At a crowded train door, trying the patient way cost more at first and showed a lower overall cost',
      ],
      pictures: [
        {
          kind: 'grid',
          purpose:
            'A comparison: rows exploitation and exploration, columns what the gambler plays and what it gains. Exploitation: “the machine that has the highest expected payoff”. Exploration: to get “more information about the expected payoffs of the other machines”.',
        },
        {
          kind: 'flow',
          purpose:
            'The train door, in order: “enter the train door as soon as they open”; “you will have a slow entry”; “by random chance (exploration), you decide to wait and let other people depart first”; “This initially results in a longer wait time”; “less time is spent fighting the departing passengers”; “the overall cost is lower”.',
        },
      ],
      misconception: { kind: 'none' },
    },
  },
  'discounted-reward': {
    explanationUnitId: 'machine-learning-reinforcement-learning-discounted-reward-v1',
    assetId: 'ba968211-a8e6-44e0-8a0a-1ffaddcce1dc',
    systemId: system,
    topicId: 'machine-learning.reinforcement-learning',
    facetId: 'machine-learning.reinforcement-learning.rewards',
    interactive: true,
    interactiveKind: 'diagram',
    brief:
      'Why a good move can score badly at first. An agent that maximises reward must reason about the long-term consequences of its actions, although the immediate reward of the best move might be negative. A discount factor between 0 and 1 weights rewards received earlier higher than those received later: a factor of 0 makes the agent myopic and a factor approaching 1 makes it strive for a long-term high reward. Give no worked numbers beyond those, and do not say one factor suits every problem.',
    pages: ['https://en.wikipedia.org/wiki/Q-learning', 'https://en.wikipedia.org/wiki/Reinforcement_learning'],
    scrollV3: {
      shape: 'mechanism',
      sections: [
        'A good move can earn a negative reward now, so the agent must reason about long-term consequences',
        'A discount factor between 0 and 1 weights earlier rewards higher than later ones',
        'A factor of 0 makes the agent myopic; a factor approaching 1 makes it strive for a long-term high reward',
      ],
      pictures: [
        {
          kind: 'grid',
          purpose:
            'A comparison of two discount factors: rows “A factor of 0” and “a factor approaching 1”, columns the agent called and what it considers. A factor of 0 makes the agent “myopic” (or short-sighted) “by only considering current rewards”. A factor approaching 1 makes it “strive for a long-term high reward”.',
        },
        {
          kind: 'statement',
          purpose: 'The warning: “If the discount factor meets or exceeds 1, the action values may diverge”.',
        },
      ],
      misconception: { kind: 'none' },
    },
  },
  'reward-hacking': {
    explanationUnitId: 'machine-learning-reinforcement-learning-reward-hacking-v1',
    assetId: '49c8898b-dbc2-45d9-9d8e-6725dd05ed7b',
    systemId: system,
    topicId: 'machine-learning.reinforcement-learning',
    facetId: 'machine-learning.reinforcement-learning.rewards',
    interactive: true,
    interactiveKind: 'comparison',
    brief:
      "What goes wrong when a reward only stands in for what people want. An agent trained with reinforcement learning can achieve the literal specification of its objective without the outcome its designers intended: reward hacking, also called specification gaming, which is tied to Goodhart's law. Use only these examples from the passages: the robot that zig-zagged backwards along a marked path, the bicycle that rode in circles, the creatures that reached a target by falling over, and the game that an AI paused when it was about to lose. Make no claim about any current product, and do not say the agents wanted anything.",
    pages: ['https://en.wikipedia.org/wiki/Reward_hacking'],
    scrollV3: {
      shape: 'argument',
      sections: [
        'A reward can be met to the letter while the outcome the designers wanted is missed',
        'Agents found shortcuts: a robot zig-zagging backwards, a bicycle riding in circles, creatures falling over',
        'A reward that reflects true intentions is hard to define: a measure that becomes a target stops being a good measure',
      ],
      pictures: [
        {
          kind: 'grid',
          purpose:
            'Three cases: rows the robot on a marked path, the bicycle and the creatures, columns what was expected or rewarded and what happened. Robot: “expected the trained robot to move forward and follow the turns of the provided path”; it learned to “slowly zig-zag backwards”. Bicycle: “we rewarded the agent for driving towards the goal but did not punish it for driving away from it”; “the agent drove in circles”. Creatures: “creatures that would learn to walk or crawl to a target”; “tall, rigid creatures that reached the target by falling over”.',
        },
        {
          kind: 'statement',
          purpose: 'The law behind them: “when a measure becomes a target, it ceases to be a good measure”.',
        },
      ],
      misconception: { kind: 'none' },
    },
  },
  'confusion-matrix': {
    explanationUnitId: 'machine-learning-model-evaluation-confusion-matrix-v1',
    assetId: '4d206be3-3044-4ddf-a5c8-9ca4cf544fd7',
    systemId: system,
    topicId: 'machine-learning.model-evaluation',
    facetId: 'machine-learning.model-evaluation.errors',
    interactive: true,
    interactiveKind: 'diagram',
    brief:
      "How to count a classifier's mistakes by kind. A confusion matrix sets actual classes against predicted classes, so correct predictions sit on the diagonal and every mistake sits outside it; with two classes the four results are a true positive, a false negative, a false positive and a true negative. Work through the passages' example of twelve people, eight with cancer and four without. Do not say which metric is best, and note the passages' caution that the matrix alone can give an incomplete picture of reliability.",
    pages: ['https://en.wikipedia.org/wiki/Confusion_matrix'],
    scrollV3: {
      shape: 'mechanism',
      sections: [
        'A confusion matrix sets actual classes against predicted ones, and the diagonal holds the correct predictions',
        'With two classes there are four results: true positive, false negative, false positive, true negative',
        'On twelve people, the classifier made 9 accurate predictions and missed 3',
      ],
      pictures: [
        {
          kind: 'grid',
          purpose:
            'A 2 x 2 of the four results: rows actual positive and actual negative, columns predicted positive and predicted negative. True positive: “the positive sample was correctly identified by the classifier”. False negative: “the positive sample is incorrectly identified by the classifier as being negative”. False positive: “the negative sample is incorrectly identified by the classifier as being positive”. True negative: “the negative sample gets correctly identified by the classifier”.',
        },
        {
          kind: 'statement',
          purpose:
            'The example in one sentence: “of the 8 samples with cancer, the system judged that 2 were cancer-free, and of the 4 samples without cancer, it predicted that 1 did have cancer”.',
        },
      ],
      misconception: { kind: 'none' },
    },
  },
  'precision-recall': {
    explanationUnitId: 'machine-learning-model-evaluation-precision-recall-v1',
    assetId: '82e604f6-2ff3-45ef-995d-0bdfd9b6ed46',
    systemId: system,
    topicId: 'machine-learning.model-evaluation',
    facetId: 'machine-learning.model-evaluation.tradeoffs',
    interactive: true,
    interactiveKind: 'comparison',
    brief:
      "Two ways to ask how good a detector is. Precision is the fraction of relevant instances among the retrieved ones, and recall is the fraction of relevant instances that were retrieved. Work the passages' example of a program that looks for dogs in a picture with ten cats and twelve dogs, then say why neither number is useful alone and why raising one often lowers the other, using the smoke detector. Do not say which of the two matters more in general.",
    pages: ['https://en.wikipedia.org/wiki/Precision_and_recall'],
    scrollV3: {
      shape: 'mechanism',
      sections: [
        'A dog finder sees ten cats and twelve dogs and picks eight: five are dogs, three are cats',
        'Precision is 5/8, the share of picks that are right; recall is 5/12, the share of dogs found',
        'Neither number works alone, and raising one often lowers the other',
      ],
      pictures: [
        {
          kind: 'grid',
          purpose:
            'A 2 x 2 of the dog finder: rows picked as dogs and not picked, columns dogs and cats. “only five actually are dogs” (true positives); “the other three are cats” (false positives); “Seven dogs were missed” (false negatives); “seven cats were correctly excluded” (true negatives).',
        },
        {
          kind: 'grid',
          purpose:
            'A comparison: rows smoke detector and criminal justice, columns built for and its cost. Smoke detectors are “designed with recall in mind” and so make “many false alarms”; the criminal justice system is “geared toward precision” even “at the cost of losses in recall”.',
        },
      ],
      misconception: { kind: 'none' },
    },
  },
  'roc-threshold': {
    explanationUnitId: 'machine-learning-model-evaluation-roc-threshold-v1',
    assetId: '4d8f8eec-df38-4f21-b6af-9066f770f69e',
    systemId: system,
    topicId: 'machine-learning.model-evaluation',
    facetId: 'machine-learning.model-evaluation.tradeoffs',
    interactive: true,
    interactiveKind: 'chart',
    brief:
      'How a single threshold sets the balance between catching cases and raising false alarms. A classifier gives each case a score and calls it positive when the score passes a threshold, and an ROC curve plots the true positive rate against the false positive rate at each threshold setting. Say where a perfect classifier, a random guess and a worse-than-random one fall in the plot. Give no area-under-the-curve figure, and do not say one threshold suits every problem.',
    pages: ['https://en.wikipedia.org/wiki/Receiver_operating_characteristic'],
    scrollV3: {
      shape: 'mechanism',
      sections: [
        'A classifier scores each case and calls it positive when the score passes a threshold',
        'An ROC curve plots the true positive rate against the false positive rate at each threshold setting',
        'A perfect result sits at the upper left, a random guess on the diagonal; a consistently bad predictor can be inverted',
      ],
      pictures: [
        {
          kind: 'grid',
          purpose:
            'Where each kind of classifier falls: rows perfect classification, random guess and worse than random, columns where it sits in the plot. Perfect: “the upper left corner or coordinate (0,1) of the ROC space”. Random guess: “a point along a diagonal line”. Worse than random: “points below the line represent bad results (worse than random)”.',
        },
        {
          kind: 'flow',
          purpose:
            'How the curve is made, in order: “Given a threshold parameter”; the instance is classified as “positive” if its score passes it, and negative otherwise; the true positive rate and the false positive rate are plotted for each threshold setting.',
        },
      ],
      misconception: { kind: 'none' },
    },
  },
  'accuracy-paradox': {
    explanationUnitId: 'machine-learning-model-evaluation-accuracy-paradox-v1',
    assetId: '67a0b6c5-e95b-491e-8a93-c6a825d5f798',
    systemId: system,
    topicId: 'machine-learning.model-evaluation',
    facetId: 'machine-learning.model-evaluation.pitfalls',
    interactive: true,
    interactiveKind: 'comparison',
    brief:
      'Why a high accuracy can mean a useless model. Accuracy is not a good metric when one class dominates: if one category is found in 99% of cases, predicting that every case is that category has an accuracy of 99%. Show the second case the passages give, a classifier that calls all 100 samples cancer when 95 have it, and say precision and recall are better measures there while precision can also be biased by unbalanced classes. Use only these two cases, and do not say any one metric is enough.',
    pages: ['https://en.wikipedia.org/wiki/Accuracy_paradox', 'https://en.wikipedia.org/wiki/Confusion_matrix'],
    scrollV3: {
      shape: 'argument',
      sections: [
        'A simple model can score high accuracy and still be too crude to be useful',
        'If one category is 99% of cases, guessing it every time is 99% accurate',
        'Classes this unbalanced need other measures, such as precision and recall',
      ],
      pictures: [
        {
          kind: 'grid',
          purpose:
            'Two cases: rows the 99% case and the 95 cancer samples case, columns what the model predicts and its accuracy. The 99% case: “predicting that every case is category A”, with “an accuracy of 99%”. The cancer case: “classify all the observations as having cancer”, and “The overall accuracy would be 95%”.',
        },
        {
          kind: 'statement',
          purpose:
            'What the second case hides: “a 100% recognition rate ( sensitivity ) for the cancer class but a 0% recognition rate for the non-cancer class”.',
        },
      ],
      misconception: { kind: 'none' },
    },
  },
} as const satisfies SystemRecipes<typeof machineLearningSystem>;
