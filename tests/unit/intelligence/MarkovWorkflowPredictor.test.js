const { MarkovWorkflowPredictor } = require('../../../electron/services/intelligence/domain/MarkovWorkflowPredictor');

describe('MarkovWorkflowPredictor Domain Model', () => {
  let predictor;

  beforeEach(() => {
    predictor = new MarkovWorkflowPredictor({
      minConfidence: 0.25,
      minTransitions: 3,
    });
  });

  test('returns empty predictions when no transitions have been trained', () => {
    expect(predictor.predictNext('product:create')).toEqual([]);
    expect(predictor.predictNext('')).toEqual([]);
    expect(predictor.predictNext(null)).toEqual([]);
  });

  test('requires minimum transitions threshold before making predictions', () => {
    // Only 2 transitions trained (below minTransitions = 3)
    predictor.train([
      { from_action: 'product:create', to_action: 'price:update' },
      { from_action: 'product:create', to_action: 'price:update' },
    ]);

    const predictions = predictor.predictNext('product:create');
    expect(predictions).toEqual([]);
  });

  test('accurately calculates transition probabilities and ranks next actions', () => {
    // Train 4 transitions from 'product:create':
    // 3 times -> 'barcode:print' (75%)
    // 1 time  -> 'category:assign' (25%)
    predictor.train([
      { from_action: 'product:create', to_action: 'barcode:print' },
      { from_action: 'product:create', to_action: 'barcode:print' },
      { from_action: 'product:create', to_action: 'barcode:print' },
      { from_action: 'product:create', to_action: 'category:assign' },
    ]);

    const predictions = predictor.predictNext('product:create');
    expect(predictions).toHaveLength(2);

    expect(predictions[0].nextAction).toBe('barcode:print');
    expect(predictions[0].probability).toBe(0.75);
    expect(predictions[0].occurrences).toBe(3);

    expect(predictions[1].nextAction).toBe('category:assign');
    expect(predictions[1].probability).toBe(0.25);
  });

  test('filters out predictions below minConfidence threshold', () => {
    predictor = new MarkovWorkflowPredictor({
      minConfidence: 0.5,
      minTransitions: 4,
    });

    predictor.train([
      { from_action: 'sale:complete', to_action: 'receipt:print' },
      { from_action: 'sale:complete', to_action: 'receipt:print' },
      { from_action: 'sale:complete', to_action: 'receipt:print' },
      { from_action: 'sale:complete', to_action: 'customer:view' }, // 25% (below 50%)
    ]);

    const predictions = predictor.predictNext('sale:complete');
    expect(predictions).toHaveLength(1);
    expect(predictions[0].nextAction).toBe('receipt:print');
  });

  test('serializes and deserializes transition matrix correctly', () => {
    predictor.train([
      { from_action: 'A', to_action: 'B' },
      { from_action: 'A', to_action: 'B' },
      { from_action: 'A', to_action: 'B' },
    ]);

    const serialized = predictor.toJSON();
    const newPredictor = new MarkovWorkflowPredictor({ minTransitions: 3 });
    newPredictor.fromJSON(serialized);

    const predictions = newPredictor.predictNext('A');
    expect(predictions[0].nextAction).toBe('B');
    expect(predictions[0].probability).toBe(1.0);
  });
});
