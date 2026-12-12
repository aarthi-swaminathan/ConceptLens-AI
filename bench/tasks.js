// Baseline task set: 5 short, original passages on different topics.
// Each task is a "page" with passages (blocks) the model must cite by id.
const BENCH_TASKS = [
  {
    id: 'photosynthesis', title: 'Photosynthesis',
    blocks: [
      'Photosynthesis is the process plants, algae and some bacteria use to turn light energy into chemical energy stored in sugar.',
      'It takes place mainly in chloroplasts, small structures inside leaf cells that contain the green pigment chlorophyll.',
      'In the light-dependent reactions, chlorophyll absorbs sunlight and splits water molecules, releasing oxygen as a by-product.',
      'The energy captured is stored briefly in ATP and NADPH, which power the next stage of the process.',
      'In the Calvin cycle, the plant uses ATP and NADPH to fix carbon dioxide from the air into glucose.',
      'Photosynthesis supplies most of the oxygen in the atmosphere and is the base of nearly every food chain on Earth.'
    ]
  },
  {
    id: 'monsoon', title: 'The Indian Monsoon',
    blocks: [
      'The Indian monsoon is a seasonal reversal of winds that brings most of the year\'s rainfall to South Asia between June and September.',
      'In summer the land heats up faster than the Indian Ocean, creating low pressure over the subcontinent that draws in moist ocean air.',
      'The south-west monsoon usually reaches Kerala in early June and spreads north across the country over the following weeks.',
      'The Western Ghats and the Himalayas force the moist air to rise, cool and release heavy rain on their windward slopes.',
      'Farmers depend on monsoon rain to grow crops such as rice, so a weak or late monsoon can hurt harvests and food prices.',
      'Climate scientists study El Niño events in the Pacific because they are often linked to weaker monsoon seasons in India.'
    ]
  },
  {
    id: 'neural-networks', title: 'How Neural Networks Learn',
    blocks: [
      'A neural network is a machine learning model made of layers of simple units called neurons that are connected by weights.',
      'Each neuron multiplies its inputs by weights, adds them up and passes the result through an activation function such as ReLU.',
      'During training the network makes a prediction, and a loss function measures how far that prediction is from the correct answer.',
      'Backpropagation calculates how much each weight contributed to the error, and gradient descent nudges the weights to reduce the loss.',
      'Repeating this over many examples lets the network learn patterns, but too much training on a small dataset can cause overfitting.',
      'Techniques like dropout and validation sets help detect and reduce overfitting so the model works on new data.'
    ]
  },
  {
    id: 'structured-outputs', title: 'Structured Outputs for AI Agents',
    blocks: [
      'Structured outputs mean asking a language model to reply in a fixed data format instead of free text, most often JSON.',
      'A JSON schema describes the allowed fields, their types and which values are permitted, such as an enum of statuses.',
      'Before an application uses a reply, it parses the text as JSON and validates every field against the schema.',
      'If validation fails, the error message is sent back to the model and it is asked to try again, usually only once or twice.',
      'Replies that still fail are handed to a person, so bad data never flows silently into the rest of the system.',
      'Streaming lets the user watch the JSON arrive token by token, but the reply is only trusted after the final validation.'
    ]
  },
  {
    id: 'water-cycle', title: 'The Water Cycle',
    blocks: [
      'The water cycle describes how water moves continuously between the oceans, the atmosphere and the land.',
      'Heat from the Sun causes evaporation from oceans, lakes and rivers, and plants release water vapour through transpiration.',
      'As water vapour rises it cools and condenses around dust particles, forming clouds.',
      'When cloud droplets grow heavy enough they fall as precipitation, such as rain, snow or hail.',
      'Some precipitation runs off into rivers and back to the sea, while some soaks into the ground and becomes groundwater.',
      'Groundwater can stay underground for thousands of years before it returns to the surface through springs or wells.'
    ]
  }
].map(t => ({ ...t, url: 'bench://' + t.id, blocks: t.blocks.map((text, i) => ({ id: 'cl-' + i, text, heading: '' })) }));

if (typeof module !== 'undefined') module.exports = { BENCH_TASKS };
