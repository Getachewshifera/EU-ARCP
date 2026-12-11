const crypto = require('node:crypto');
const SeedState = require('../models/SeedState');
const University = require('../models/University');
const { seedUniversities } = require('../seeders/universitySeeder');

const SEED_STATE_ID = 'ethiopian-universities-initial-v1';
const LEASE_DURATION_MS = 2 * 60 * 1000;
const LEASE_REFRESH_MS = 30 * 1000;
const LOCK_POLL_MS = 250;

function wait(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function startLeaseHeartbeat(SeedStateModel, owner) {
  let stopped = false;
  let renewalInProgress = false;
  let renewalError = null;

  const timer = setInterval(async () => {
    if (stopped || renewalInProgress || renewalError) return;
    renewalInProgress = true;
    try {
      const result = await SeedStateModel.updateOne({
        _id: SEED_STATE_ID,
        status: 'running',
        owner,
      }, {
        $set: { leaseExpiresAt: new Date(Date.now() + LEASE_DURATION_MS) },
      });
      if (result.matchedCount !== 1) {
        renewalError = new Error('The initial university seed lock was lost.');
      }
    } catch (error) {
      renewalError = new Error(`Unable to renew the initial university seed lock: ${error.name || 'DatabaseError'}`);
    } finally {
      renewalInProgress = false;
    }
  }, LEASE_REFRESH_MS);

  if (typeof timer.unref === 'function') timer.unref();

  return {
    async stop() {
      if (!stopped) {
        stopped = true;
        clearInterval(timer);
      }
      while (renewalInProgress) await wait(10);
      return renewalError;
    },
  };
}

async function acquireSeedLock(SeedStateModel) {
  while (true) {
    const current = await SeedStateModel.findById(SEED_STATE_ID).lean();
    if (current?.status === 'complete') return { complete: true };

    const now = new Date();
    const leaseExpiresAt = current?.leaseExpiresAt ? new Date(current.leaseExpiresAt) : null;
    if (current?.status === 'running' && leaseExpiresAt && leaseExpiresAt > now) {
      await wait(LOCK_POLL_MS);
      continue;
    }

    const owner = crypto.randomUUID();
    const phase = current?.phase || 'detecting';
    try {
      const lock = await SeedStateModel.findOneAndUpdate({
        _id: SEED_STATE_ID,
        status: { $ne: 'complete' },
        $or: [
          { leaseExpiresAt: { $exists: false } },
          { leaseExpiresAt: { $lte: now } },
        ],
      }, {
        $set: {
          status: 'running',
          phase,
          owner,
          leaseExpiresAt: new Date(now.getTime() + LEASE_DURATION_MS),
        },
      }, {
        new: true,
        upsert: true,
      }).lean();

      if (lock?.owner === owner) return { owner, phase };
    } catch (error) {
      if (error.code === 11000) continue;
      throw new Error(`Unable to acquire the initial university seed lock: ${error.message}`);
    }
  }
}

async function completeSeed(SeedStateModel, owner, mode) {
  const result = await SeedStateModel.updateOne({
    _id: SEED_STATE_ID,
    status: 'running',
    owner,
  }, {
    $set: {
      status: 'complete',
      phase: 'complete',
      mode,
      completedAt: new Date(),
    },
    $unset: {
      owner: 1,
      leaseExpiresAt: 1,
    },
  });
  if (result.matchedCount !== 1) {
    throw new Error('Unable to record completion of the initial university seed.');
  }
}

async function releaseSeedLock(SeedStateModel, owner) {
  try {
    await SeedStateModel.updateOne({
      _id: SEED_STATE_ID,
      status: 'running',
      owner,
    }, {
      $set: { leaseExpiresAt: new Date(0) },
    });
  } catch (error) {
    console.error('Unable to release the initial university seed lock:', error.name || 'DatabaseError');
  }
}

function createUniversitySeedInitializer({
  SeedStateModel = SeedState,
  UniversityModel = University,
  seed = seedUniversities,
} = {}) {
  return async function ensureInitialUniversitySeeded() {
    const lock = await acquireSeedLock(SeedStateModel);
    if (lock.complete) {
      console.log('Initial university seed is already complete; skipping.');
      return { seeded: false, reason: 'complete' };
    }

    const heartbeat = startLeaseHeartbeat(SeedStateModel, lock.owner);
    try {
      if (lock.phase === 'detecting') {
        const existingCount = await UniversityModel.countDocuments({});
        if (existingCount > 0) {
          const heartbeatError = await heartbeat.stop();
          if (heartbeatError) throw heartbeatError;
          await completeSeed(SeedStateModel, lock.owner, 'existing');
          console.log(`Existing database detected (${existingCount} universities); initial seed marked complete without changes.`);
          return { seeded: false, reason: 'existing' };
        }

        const result = await SeedStateModel.updateOne({
          _id: SEED_STATE_ID,
          status: 'running',
          owner: lock.owner,
        }, {
          $set: {
            phase: 'seeding',
            leaseExpiresAt: new Date(Date.now() + LEASE_DURATION_MS),
          },
        });
        if (result.matchedCount !== 1) {
          throw new Error('Unable to record the initial university seed phase.');
        }
      }

      await seed({ connectIfNeeded: false });
      const heartbeatError = await heartbeat.stop();
      if (heartbeatError) throw heartbeatError;
      await completeSeed(SeedStateModel, lock.owner, 'seeded');
      return { seeded: true, reason: 'seeded' };
    } catch (error) {
      await heartbeat.stop();
      await releaseSeedLock(SeedStateModel, lock.owner);
      throw new Error(`Initial university setup failed: ${error.message}`);
    }
  };
}

const ensureInitialUniversitySeeded = createUniversitySeedInitializer();

module.exports = {
  createUniversitySeedInitializer,
  ensureInitialUniversitySeeded,
};
