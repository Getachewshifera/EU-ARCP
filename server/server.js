// Purpose: Creates the Express app, configures middleware, exposes the health check, and starts the API.
const cors = require('cors');
const express = require('express');
const http = require('http');

const {
  PORT,
  CLIENT_ORIGINS,
  JWT_SECRET,
  MONGODB_URI,
  NODE_ENV,
  PUBLIC_API_URL,
} = require('./config/environment');
const telebirrService = require('./services/telebirrService');
const { verifyStorageConnection } = require('./config/storage');
const { connectDatabase } = require('./config/database');
const mongoose = require('mongoose');
const { ensureInitialUniversitySeeded } = require('./services/universitySeedInitializer');
const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const adminRoutes = require('./routes/adminRoutes');
const registrationRoutes = require('./routes/registrationRoutes');
const materialRoutes = require('./routes/materialRoutes');
const groupRoutes = require('./routes/groupRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const privateMessageRoutes = require('./routes/privateMessageRoutes');
const reportRoutes = require('./routes/reportRoutes');
const contactRoutes = require('./routes/contactRoutes');
const universityRoutes = require('./routes/universityRoutes');
const academicRoutes = require('./routes/academicRoutes');
const categoryRoutes = require('./routes/categoryRoutes');
const settingRoutes = require('./routes/settingRoutes');
const siteRoutes = require('./routes/siteRoutes');
const postRoutes = require('./routes/postRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const { attachSocketServer } = require('./sockets/socket');
const maintenanceMiddleware = require('./middleware/maintenanceMiddleware');
const { getAvatar } = require('./controllers/avatarController');
require('./middleware/uploadMiddleware');
const notFoundMiddleware = require('./middleware/notFoundMiddleware');
const errorMiddleware = require('./middleware/errorMiddleware');

const app = express();
app.disable('x-powered-by');
const startupState = {
  enforced: false,
  ready: false,
  storageReady: false,
};

function servicesReady() {
  return startupState.ready
    && startupState.storageReady
    && mongoose.connection.readyState === 1;
}

app.use(cors({
  origin(origin, callback) {
    if (!origin || CLIENT_ORIGINS.includes(origin)) return callback(null, true);
    const error = new Error('Origin is not allowed by CORS.');
    error.status = 403;
    return callback(error);
  },
  methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  optionsSuccessStatus: 204,
  preflightContinue: false,
}));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));
app.get('/api/health', (_request, response) => {
  const ready = servicesReady();
  return response.status(ready ? 200 : 503).json({ status: ready ? 'ok' : 'unavailable' });
});
app.use('/api', (_request, response, next) => {
  if (startupState.enforced && !servicesReady()) {
    return response.status(503).json({ status: 'unavailable' });
  }
  return next();
});
const path = require('path');
const { avatarDirectory, uploadDirectory } = require('./middleware/uploadMiddleware');
app.use('/avatars', express.static(avatarDirectory));
app.get('/avatars/:filename', getAvatar);
app.get('/legacy-avatars/:filename', (request, response, next) => {
  const { filename } = request.params;
  if (!/^\d+-[a-f\d]+\.(?:jpe?g|png)$/i.test(filename)) return response.sendStatus(404);
  return response.sendFile(path.join(uploadDirectory, filename), (error) => {
    if (!error) return;
    if (error.code === 'ENOENT') return response.sendStatus(404);
    return next(error);
  });
});
app.use('/api', maintenanceMiddleware);
app.use('/api/auth', authRoutes);
app.use('/api/site', siteRoutes);
app.use('/api/posts', postRoutes);
app.use('/api/payments', paymentRoutes);

app.use('/api/users', userRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/registrations', registrationRoutes);
app.use('/api/materials', materialRoutes);
app.use('/api/groups', groupRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/private-messages', privateMessageRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/contact', contactRoutes);
app.use('/api/universities', universityRoutes);
app.use('/api/academic', academicRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/settings', settingRoutes);
app.use('/api', dashboardRoutes);

app.use(notFoundMiddleware);
app.use(errorMiddleware);

async function startServer() {
  let httpServer;
  try {
    if (JWT_SECRET.trim().length < 32) {
      throw new Error('JWT_SECRET must contain at least 32 characters.');
    }
    if (PORT === null) {
      throw new Error('PORT must be assigned by the hosting platform in production.');
    }
    if (NODE_ENV === 'production' && !PUBLIC_API_URL) {
      throw new Error('PUBLIC_API_URL is required in production.');
    }

    startupState.enforced = true;
    startupState.ready = false;
    startupState.storageReady = false;
    httpServer = http.createServer(app);
    attachSocketServer(httpServer, servicesReady);
    await new Promise((resolve, reject) => {
      const onError = (error) => {
        httpServer.removeListener('listening', onListening);
        reject(error);
      };
      const onListening = () => {
        httpServer.removeListener('error', onError);
        resolve();
      };
      httpServer.once('error', onError);
      httpServer.once('listening', onListening);
      httpServer.listen(PORT, '0.0.0.0');
    });

    const address = httpServer.address();
    const actualPort = address && typeof address === 'object' ? address.port : PORT;
    console.log(`EU-ARCP API listening on port ${actualPort}`);
    console.log('Verifying private Supabase Storage bucket...');
    await verifyStorageConnection();
    startupState.storageReady = true;
    console.log('Connecting to MongoDB...');
    await connectDatabase(MONGODB_URI);
    console.log('Checking initial university seed state...');
    await ensureInitialUniversitySeeded();
    const telebirrIssues = telebirrService.getConfigurationIssues();
    if (telebirrIssues.length) {
      console.warn('Telebirr payments are unavailable:', telebirrIssues.join(' '));
    }
    startupState.ready = true;
    console.log(`EU-ARCP API is ready on port ${actualPort}`);
    return httpServer;
  } catch (error) {
    startupState.ready = false;
    if (httpServer?.listening) {
      await new Promise((resolve) => httpServer.close(resolve));
    }
    throw error;
  }
}

if (require.main === module) {
  startServer().catch((error) => {
    console.error('Failed to start the server:', error.message);
    process.exit(1);
  });
}

module.exports = app;
