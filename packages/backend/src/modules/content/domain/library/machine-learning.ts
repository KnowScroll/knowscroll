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
      'How attention decides what to look at. Each word is given an importance, as a weight, relative to the other words in the sequence; the weights come from a scaled dot-product of queries and keys passed through a softmax, and they weight the value vectors the model passes on. Say this in words, with no made-up numbers. Do not imply that attention works like human attention.',
    pages: ['https://en.wikipedia.org/wiki/Attention_(machine_learning)'],
  },
  'attention-example': {
    explanationUnitId: 'machine-learning-attention-example-v1',
    assetId: '826377f5-a198-4b25-b300-3a92bcdc251a',
    systemId: system,
    topicId: 'machine-learning.attention',
    facetId: 'machine-learning.attention.example',
    brief:
      'A worked example of attention in translation. An encoder–decoder that squeezes a whole sentence into one fixed-length vector loses detail on long inputs; attention lets the decoder, at each step, score how well every input word’s hidden vector matches its current state, turn the scores into weights with a softmax, and mix the input vectors by those weights into a fresh context vector. Apply it once to the example, “the zone of international control” becoming “la zone de contrôle international”: walk the step that writes “contrôle” after “la zone de”, and note that the French puts the last two words in the other order while every step still scores every English word wherever it stands. Give no weights and do not say which English word any step weighs most, because the passages show none, and do not claim the model understands the sentence as a person does.',
    pages: ['https://en.wikipedia.org/wiki/Seq2seq'],
  },
  'attention-limits': {
    explanationUnitId: 'machine-learning-attention-limits-v1',
    assetId: '8a415156-1be7-4821-b187-1041ded396af',
    systemId: system,
    topicId: 'machine-learning.attention',
    facetId: 'machine-learning.attention.limits',
    brief:
      'What attention does and what it costs. Attention gives each token a weight relative to the other tokens in a sequence, so a token has direct access to any part of a sentence. Say what the supplied passages state about its limits: without positional encoding it does not see order, a decoder cannot attend to future outputs, and comparing every token with every other makes the computational and memory cost grow quadratically with the sequence length. Do not say attention weights prove reasoning, do not claim they are a full account of why a model gave its answer, and do not say the cost problem is solved.',
    pages: [
      'https://en.wikipedia.org/wiki/Attention_(machine_learning)',
      'https://en.wikipedia.org/wiki/Transformer_(deep_learning)',
    ],
  },
  'transformer-architecture': {
    explanationUnitId: 'machine-learning-transformers-architecture-v1',
    assetId: '4a12c755-085a-4b24-8d28-5e0dd634d251',
    systemId: system,
    topicId: 'machine-learning.transformers',
    facetId: 'machine-learning.transformers.architecture',
    brief:
      'How a transformer differs from the recurrent networks before it. Text becomes tokens, each token becomes a vector, and layers of attention let every token take account of the others at once, so that the work can run in parallel instead of one token at a time. Compare the older word-by-word design with the transformer design. Make no claims about any named product’s size or training data.',
    pages: ['https://en.wikipedia.org/wiki/Transformer_(deep_learning)'],
  },
  'token-embeddings': {
    explanationUnitId: 'machine-learning-transformers-embeddings-v1',
    assetId: '4014609c-968b-423c-8617-ca7f3a66ff8a',
    systemId: system,
    topicId: 'machine-learning.transformers',
    facetId: 'machine-learning.transformers.embeddings',
    brief:
      'How words become numbers a model can use. Each word or token is mapped to a list of numbers, called an embedding, learned so that tokens used in similar ways end up close together. Explain what closeness captures and what it misses, such as a word with several senses, which later token-level embeddings address. Do not call the numbers definitions or distance a dictionary of meaning.',
    pages: ['https://en.wikipedia.org/wiki/Word_embedding'],
  },
  'next-token-generation': {
    explanationUnitId: 'machine-learning-transformers-generation-v1',
    assetId: '2973a191-5795-49c1-aab3-1beed81dfa8d',
    systemId: system,
    topicId: 'machine-learning.transformers',
    facetId: 'machine-learning.transformers.generation',
    brief:
      'How a language model writes text. A generative pre-trained transformer is built from the transformer’s decoder alone and is first trained on a large body of unlabelled text to predict the next token; when it writes, each token it adds can draw only on the tokens before it, because the decoder cannot attend to outputs it has not produced yet. Describe that writing loop once, then say that such a model is afterwards fine-tuned to adapt it to tasks, and that reinforcement learning from human feedback brings its behaviour closer to what people prefer. Do not describe an encoder or a translator, give no probabilities, and make no claim either way about whether the model plans ahead.',
    pages: [
      'https://en.wikipedia.org/wiki/Generative_pre-trained_transformer',
      'https://en.wikipedia.org/wiki/Attention_(machine_learning)',
    ],
  },
  'gradient-descent': {
    explanationUnitId: 'machine-learning-training-gradient-descent-v1',
    assetId: 'de9fccf7-d8b5-4dce-8f89-fbda41fd41e9',
    systemId: system,
    topicId: 'machine-learning.training',
    facetId: 'machine-learning.training.optimization',
    brief:
      'How a model learns by taking small downhill steps. Gradient descent repeatedly steps opposite to the gradient of the function it is minimising, like a walker feeling the slope on a foggy mountain. Say what a step size that is too small and one that is too large do, and that finding a good step size is an important practical problem; give no made-up numbers. Do not claim real training has one smooth valley or always finds the best answer.',
    pages: ['https://en.wikipedia.org/wiki/Gradient_descent'],
  },
  'training-by-example': {
    explanationUnitId: 'machine-learning-training-examples-v1',
    assetId: 'cd3f16dc-5649-4cad-917d-c0ed5074270c',
    systemId: system,
    topicId: 'machine-learning.training',
    facetId: 'machine-learning.training.examples',
    brief:
      'How a network learns from examples. A network is made of connected units whose connections carry weights; training shows it many labelled examples, such as images known to show a starfish or a sea urchin, and the weights come to link features such as a ring-textured outline to the right label. Go through one example and show how a weak or misleading association can make a mistake. Do not name the update algorithm unless a supplied passage does, and do not say the network works like a brain.',
    pages: ['https://en.wikipedia.org/wiki/Neural_network_(machine_learning)'],
  },
  overfitting: {
    explanationUnitId: 'machine-learning-training-overfitting-v1',
    assetId: 'f327b241-c332-4865-9e56-a1e240b3de1e',
    systemId: system,
    topicId: 'machine-learning.training',
    facetId: 'machine-learning.training.generalization',
    brief:
      'Why doing well on training data is not enough. A model that matches its training data too closely, or is trained too long, can fit noise and then do worse on new data, while a model that is too simple underfits; techniques such as cross-validation and regularisation lessen overfitting. Explain in words how a model that is too simple, one that fits too closely and a balance between them differ; use no made-up curves or numbers. Do not imply that bigger models always overfit or that a held-out score guarantees real-world performance.',
    pages: ['https://en.wikipedia.org/wiki/Overfitting'],
  },
  'long-input-cost': {
    explanationUnitId: 'machine-learning-efficiency-long-inputs-v1',
    assetId: '48d8860f-7e0b-445c-8945-af6022bc2e40',
    systemId: system,
    topicId: 'machine-learning.efficiency',
    facetId: 'machine-learning.efficiency.long-inputs',
    brief:
      'Why long inputs are expensive and how designs ease it. Standard self-attention compares every token with every other, so its computation and memory grow with the square of the input length. Researchers have proposed sparse attention and memory-efficient designs that reduce the cost and allow longer context windows. Say that the cost grows with the square of the input length in words, with no made-up numbers. Do not say the cost is eliminated, and name no product or price.',
    pages: ['https://en.wikipedia.org/wiki/Generative_pre-trained_transformer'],
  },
  'mixture-of-experts': {
    explanationUnitId: 'machine-learning-efficiency-sparsity-v1',
    assetId: 'ec74b8e9-c781-47a1-a079-badb4ac1b805',
    systemId: system,
    topicId: 'machine-learning.efficiency',
    facetId: 'machine-learning.efficiency.sparsity',
    brief:
      'How a model can be large yet cheap to run. In a mixture of experts several expert networks share a job and a gating function decides how to weight them; in deep learning the key goal is to reduce computing cost, so for each input only a small subset of experts is used. Compare using every expert with using only a small subset of them. Do not claim every large model uses this design.',
    pages: ['https://en.wikipedia.org/wiki/Mixture_of_experts'],
  },
  'subword-tokens': {
    explanationUnitId: 'machine-learning-efficiency-tokens-v1',
    assetId: 'a208655b-0cb0-479d-b91c-0c60b16bd33e',
    systemId: system,
    topicId: 'machine-learning.efficiency',
    facetId: 'machine-learning.efficiency.tokens',
    brief:
      'How text is cut into tokens. Byte-pair encoding began as a compression method that repeatedly replaces the most common pair of symbols with a new symbol, and a modified form builds the vocabularies of large language models by repeatedly merging common pairs of characters. Go through a few merges on a tiny example. Say what happens to a symbol the vocabulary cannot encode. Do not claim every model tokenizes the same way.',
    pages: ['https://en.wikipedia.org/wiki/Byte_pair_encoding'],
  },
  'filtering-approaches': {
    explanationUnitId: 'machine-learning-recommender-systems-filtering-approaches-v1',
    assetId: 'c52c5f62-2869-4420-b156-5e328c53633c',
    systemId: system,
    topicId: 'machine-learning.recommender-systems',
    facetId: 'machine-learning.recommender-systems.approaches',
    brief:
      "How a service chooses what to suggest. Collaborative filtering builds a model from a user's past behaviour and from similar decisions of other users, while content-based filtering uses the properties of an item to suggest items with similar properties. Compare them through the two music services the passages describe, Last.fm and Pandora, and say what each needs and where each is limited. Do not claim any system understands what a person wants.",
    pages: ['https://en.wikipedia.org/wiki/Recommender_system'],
  },
  'similar-users': {
    explanationUnitId: 'machine-learning-recommender-systems-similar-users-v1',
    assetId: '94f854ba-c9a8-43c3-a022-6ccde470e0c6',
    systemId: system,
    topicId: 'machine-learning.recommender-systems',
    facetId: 'machine-learning.recommender-systems.similarity',
    brief:
      'How collaborative filtering recommends. A user rates items; the system finds the people whose ratings are most similar and recommends what those people rated highly and this user has not rated yet. Contrast the user-based way with the item-based way, which builds an item-item matrix, and say why this beats giving every item one average score. Do not say a recommendation is a prediction of what the user must like.',
    pages: ['https://en.wikipedia.org/wiki/Collaborative_filtering'],
  },
  'latent-factors': {
    explanationUnitId: 'machine-learning-recommender-systems-latent-factors-v1',
    assetId: 'd30556e1-d432-4d6a-b4d1-951d2403fb86',
    systemId: system,
    topicId: 'machine-learning.recommender-systems',
    facetId: 'machine-learning.recommender-systems.similarity',
    brief:
      'How matrix factorization predicts ratings. It splits the table of user-item interactions into the product of two smaller matrices, one with a row for each user and one with a column for each item, and the row or column of a user or an item is its latent factors. Say what one latent factor gives (the most popular items for everyone) and what more factors add, stopping at "quality improves, then decreases". Give no ratings or prediction numbers, since the passages show none readable.',
    pages: ['https://en.wikipedia.org/wiki/Matrix_factorization_(recommender_systems)'],
  },
  'cold-start': {
    explanationUnitId: 'machine-learning-recommender-systems-cold-start-v1',
    assetId: 'd4215fe0-4dc7-417f-9042-8a8775ec468c',
    systemId: system,
    topicId: 'machine-learning.recommender-systems',
    facetId: 'machine-learning.recommender-systems.cold-start',
    brief:
      'Why recommenders struggle at the start. The cold start problem is that a system cannot draw any inferences for users or items about which it has not yet gathered enough information, and it comes in three kinds: a new community, a new item and a new user. Say what is missing in each, and name the ways around it that the passages give: pairing collaborative with content-based filtering, offering the most popular items, and asking a new user for preferences. Do not claim any of these removes the problem.',
    pages: ['https://en.wikipedia.org/wiki/Cold_start_(recommender_systems)'],
  },
  'reinforcement-loop': {
    explanationUnitId: 'machine-learning-reinforcement-learning-reinforcement-loop-v1',
    assetId: '37413661-e1f6-4110-9e9a-2da758dc02a2',
    systemId: system,
    topicId: 'machine-learning.reinforcement-learning',
    facetId: 'machine-learning.reinforcement-learning.loop',
    brief:
      'How a program learns from rewards instead of labelled examples. An agent acts in an environment: at each time step it receives the current state and a reward, chooses an action, and the environment moves to a new state, and the aim is a policy that maximises the reward that accumulates. Contrast it with supervised and unsupervised learning, which find patterns in labelled and unlabelled data. Do not say the agent understands its goal.',
    pages: ['https://en.wikipedia.org/wiki/Reinforcement_learning'],
  },
  'exploration-exploitation': {
    explanationUnitId: 'machine-learning-reinforcement-learning-exploration-exploitation-v1',
    assetId: '08704efa-d2fe-4bfa-b97e-735c886aa033',
    systemId: system,
    topicId: 'machine-learning.reinforcement-learning',
    facetId: 'machine-learning.reinforcement-learning.exploration',
    brief:
      'Why a learner cannot simply repeat what has worked. A gambler at a row of slot machines does not know what each pays: playing the machine with the highest expected payoff is exploitation, trying the others to learn about their payoffs is exploration, and the gambler faces the trade-off at every trial. Then follow the train-boarding example, where trying a patient strategy cost more at first and showed a lower overall cost. Give no payoffs or probabilities, and do not say the best balance is known.',
    pages: ['https://en.wikipedia.org/wiki/Multi-armed_bandit', 'https://en.wikipedia.org/wiki/Q-learning'],
  },
  'discounted-reward': {
    explanationUnitId: 'machine-learning-reinforcement-learning-discounted-reward-v1',
    assetId: 'ba968211-a8e6-44e0-8a0a-1ffaddcce1dc',
    systemId: system,
    topicId: 'machine-learning.reinforcement-learning',
    facetId: 'machine-learning.reinforcement-learning.rewards',
    brief:
      'Why a good move can score badly at first. An agent that maximises reward must reason about the long-term consequences of its actions, although the immediate reward of the best move might be negative. A discount factor between 0 and 1 weights rewards received earlier higher than those received later: a factor of 0 makes the agent myopic and a factor approaching 1 makes it strive for a long-term high reward. Give no worked numbers beyond those, and do not say one factor suits every problem.',
    pages: ['https://en.wikipedia.org/wiki/Q-learning', 'https://en.wikipedia.org/wiki/Reinforcement_learning'],
  },
  'reward-hacking': {
    explanationUnitId: 'machine-learning-reinforcement-learning-reward-hacking-v1',
    assetId: '49c8898b-dbc2-45d9-9d8e-6725dd05ed7b',
    systemId: system,
    topicId: 'machine-learning.reinforcement-learning',
    facetId: 'machine-learning.reinforcement-learning.rewards',
    brief:
      "What goes wrong when a reward only stands in for what people want. An agent trained with reinforcement learning can achieve the literal specification of its objective without the outcome its designers intended: reward hacking, also called specification gaming, which is tied to Goodhart's law. Use only these examples from the passages: the robot that zig-zagged backwards along a marked path, the bicycle that rode in circles, the creatures that reached a target by falling over, and the game that an AI paused when it was about to lose. Make no claim about any current product, and do not say the agents wanted anything.",
    pages: ['https://en.wikipedia.org/wiki/Reward_hacking'],
  },
  'confusion-matrix': {
    explanationUnitId: 'machine-learning-model-evaluation-confusion-matrix-v1',
    assetId: '4d206be3-3044-4ddf-a5c8-9ca4cf544fd7',
    systemId: system,
    topicId: 'machine-learning.model-evaluation',
    facetId: 'machine-learning.model-evaluation.errors',
    brief:
      "How to count a classifier's mistakes by kind. A confusion matrix sets actual classes against predicted classes, so correct predictions sit on the diagonal and every mistake sits outside it; with two classes the four results are a true positive, a false negative, a false positive and a true negative. Work through the passages' example of twelve people, eight with cancer and four without. Do not say which metric is best, and note the passages' caution that the matrix alone can give an incomplete picture of reliability.",
    pages: ['https://en.wikipedia.org/wiki/Confusion_matrix'],
  },
  'precision-recall': {
    explanationUnitId: 'machine-learning-model-evaluation-precision-recall-v1',
    assetId: '82e604f6-2ff3-45ef-995d-0bdfd9b6ed46',
    systemId: system,
    topicId: 'machine-learning.model-evaluation',
    facetId: 'machine-learning.model-evaluation.tradeoffs',
    brief:
      "Two ways to ask how good a detector is. Precision is the fraction of relevant instances among the retrieved ones, and recall is the fraction of relevant instances that were retrieved. Work the passages' example of a program that looks for dogs in a picture with ten cats and twelve dogs, then say why neither number is useful alone and why raising one often lowers the other, using the smoke detector. Do not say which of the two matters more in general.",
    pages: ['https://en.wikipedia.org/wiki/Precision_and_recall'],
  },
  'roc-threshold': {
    explanationUnitId: 'machine-learning-model-evaluation-roc-threshold-v1',
    assetId: '4d8f8eec-df38-4f21-b6af-9066f770f69e',
    systemId: system,
    topicId: 'machine-learning.model-evaluation',
    facetId: 'machine-learning.model-evaluation.tradeoffs',
    brief:
      'How a single threshold sets the balance between catching cases and raising false alarms. A classifier gives each case a score and calls it positive when the score passes a threshold, and an ROC curve plots the true positive rate against the false positive rate at each threshold setting. Say where a perfect classifier, a random guess and a worse-than-random one fall in the plot. Give no area-under-the-curve figure, and do not say one threshold suits every problem.',
    pages: ['https://en.wikipedia.org/wiki/Receiver_operating_characteristic'],
  },
  'accuracy-paradox': {
    explanationUnitId: 'machine-learning-model-evaluation-accuracy-paradox-v1',
    assetId: '67a0b6c5-e95b-491e-8a93-c6a825d5f798',
    systemId: system,
    topicId: 'machine-learning.model-evaluation',
    facetId: 'machine-learning.model-evaluation.pitfalls',
    brief:
      'Why a high accuracy can mean a useless model. Accuracy is not a good metric when one class dominates: if one category is found in 99% of cases, predicting that every case is that category has an accuracy of 99%. Show the second case the passages give, a classifier that calls all 100 samples cancer when 95 have it, and say precision and recall are better measures there while precision can also be biased by unbalanced classes. Use only these two cases, and do not say any one metric is enough.',
    pages: ['https://en.wikipedia.org/wiki/Accuracy_paradox', 'https://en.wikipedia.org/wiki/Confusion_matrix'],
  },
} as const satisfies SystemRecipes<typeof machineLearningSystem>;
