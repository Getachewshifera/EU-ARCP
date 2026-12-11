const assert = require('node:assert/strict');
const test = require('node:test');
const { createUniversitySeedInitializer } = require('../services/universitySeedInitializer');

function createSeedStateModel(initialState = null) {
  let state = initialState ? { ...initialState } : null;

  function query(value) {
    return { lean: async () => (value ? { ...value } : null) };
  }

  return {
    read() {
      return state ? { ...state } : null;
    },
    findById(id) {
      return query(state?._id === id ? state : null);
    },
    findOneAndUpdate(filter, update, options) {
      return {
        lean: async () => {
          const expired = !state?.leaseExpiresAt
            || new Date(state.leaseExpiresAt) <= new Date();
          const canClaim = state
            && state._id === filter._id
            && state.status !== 'complete'
            && expired;

          if (!state && options.upsert) {
            state = { _id: filter._id, ...update.$set };
          } else if (canClaim) {
            state = { ...state, ...update.$set };
          } else if (options.upsert) {
            const error = new Error('Duplicate seed state id.');
            error.code = 11000;
            throw error;
          }

          return state ? { ...state } : null;
        },
      };
    },
    async updateOne(filter, update) {
      if (!state
        || state._id !== filter._id
        || state.status !== filter.status
        || state.owner !== filter.owner) {
        return { matchedCount: 0 };
      }

      state = { ...state, ...(update.$set || {}) };
      for (const field of Object.keys(update.$unset || {})) delete state[field];
      return { matchedCount: 1 };
    },
  };
}

function makeInitializer({ initialState, universityCount, seed }) {
  const seedState = createSeedStateModel(initialState);
  const UniversityModel = {
    async countDocuments() {
      return universityCount.value;
    },
  };
  return {
    ensureInitialUniversitySeeded: createUniversitySeedInitializer({
      SeedStateModel: seedState,
      UniversityModel,
      seed,
    }),
    seedState,
    universityCount,
  };
}

test('fresh database is seeded once and persists completion across restarts', async () => {
  let seedCalls = 0;
  const count = { value: 0 };
  const initializer = makeInitializer({
    universityCount: count,
    seed: async (options) => {
      assert.deepEqual(options, { connectIfNeeded: false });
      seedCalls += 1;
      count.value = 40;
    },
  });

  const initialResult = await initializer.ensureInitialUniversitySeeded();
  assert.deepEqual(initialResult, { seeded: true, reason: 'seeded' });
  assert.equal(seedCalls, 1);
  assert.equal(initializer.seedState.read().status, 'complete');
  assert.equal(initializer.seedState.read().mode, 'seeded');

  count.value = 39;
  const afterDeletion = await initializer.ensureInitialUniversitySeeded();
  assert.deepEqual(afterDeletion, { seeded: false, reason: 'complete' });
  count.value = 40;
  const afterAdminCreate = await initializer.ensureInitialUniversitySeeded();
  assert.deepEqual(afterAdminCreate, { seeded: false, reason: 'complete' });
  assert.equal(seedCalls, 1);
});

test('existing database is marked initialized without running the initial seed', async () => {
  let seedCalls = 0;
  const initializer = makeInitializer({
    universityCount: { value: 7 },
    seed: async () => { seedCalls += 1; },
  });

  const result = await initializer.ensureInitialUniversitySeeded();

  assert.deepEqual(result, { seeded: false, reason: 'existing' });
  assert.equal(seedCalls, 0);
  assert.equal(initializer.seedState.read().status, 'complete');
  assert.equal(initializer.seedState.read().mode, 'existing');
});

test('concurrent startup attempts run the initial seed only once', async () => {
  let seedCalls = 0;
  const count = { value: 0 };
  const initializer = makeInitializer({
    universityCount: count,
    seed: async () => {
      seedCalls += 1;
      await new Promise((resolve) => setTimeout(resolve, 30));
      count.value = 40;
    },
  });

  const results = await Promise.all([
    initializer.ensureInitialUniversitySeeded(),
    initializer.ensureInitialUniversitySeeded(),
  ]);

  assert.equal(seedCalls, 1);
  assert.equal(results.filter((result) => result.reason === 'seeded').length, 1);
  assert.equal(results.filter((result) => result.reason === 'complete').length, 1);
  assert.equal(initializer.seedState.read().status, 'complete');
});

test('an expired interrupted seed resumes instead of treating partial data as legacy data', async () => {
  let seedCalls = 0;
  const initializer = makeInitializer({
    initialState: {
      _id: 'ethiopian-universities-initial-v1',
      status: 'running',
      phase: 'seeding',
      owner: 'previous-process',
      leaseExpiresAt: new Date(0),
    },
    universityCount: { value: 12 },
    seed: async () => { seedCalls += 1; },
  });

  const result = await initializer.ensureInitialUniversitySeeded();

  assert.deepEqual(result, { seeded: true, reason: 'seeded' });
  assert.equal(seedCalls, 1);
  assert.equal(initializer.seedState.read().mode, 'seeded');
});
