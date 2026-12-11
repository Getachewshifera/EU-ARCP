// Purpose: Database connection configuration and setup.
const mongoose = require('mongoose');

let connectionPromise;

async function connectDatabase(mongoUri) {
  const uri = (mongoUri || process.env.MONGODB_URI || '').trim();
  if (!uri) throw new Error('MONGODB_URI is required to start the API.');
  if (!/^mongodb(?:\+srv)?:\/\//i.test(uri)) {
    throw new Error('MONGODB_URI must use mongodb:// or mongodb+srv://.');
  }
  if (mongoose.connection.readyState === 1) return mongoose.connection;
  if (connectionPromise) return connectionPromise;

  mongoose.set('strictQuery', true);
  connectionPromise = (async () => {
    try {
      if (mongoose.connection.readyState === 2) {
        await mongoose.connection.asPromise();
      } else {
        await mongoose.connect(uri);
      }
      console.log('MongoDB connected successfully.');
      return mongoose.connection;
    } catch (error) {
      console.error('MongoDB connection failed:', error.name || 'DatabaseError');
      throw new Error('MongoDB connection failed. Check MONGODB_URI and Atlas network access.');
    } finally {
      connectionPromise = undefined;
    }
  })();
  return connectionPromise;
}

async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    console.log('MongoDB disconnected.');
  }
}

module.exports = { connectDatabase, disconnectDatabase };
