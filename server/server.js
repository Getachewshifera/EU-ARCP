// Purpose: Creates the Express app, configures middleware, exposes the health check, and starts the API.
const cors = require('cors');
const express = require('express');
const http = require('http');

const { PORT, CLIENT_ORIGINS, MONGODB_URI } = require('./config/environment');
const telebirrService = require('./services/telebirrService');
const { verifyStorageConnection } = require('./config/storage');
const { connectDatabase } = require('./config/database');
const mongoose = require('mongoose');
const { seedUniversities } = require('./seeders/universitySeeder');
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
require('./middleware/uploadMiddleware');
const notFoundMiddleware = require('./middleware/notFoundMiddleware');
const errorMiddleware = require('./middleware/errorMiddleware');

const app = express();
app.disable('x-powered-by');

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
}));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));
const path = require('path');
const { avatarDirectory, uploadDirectory } = require('./middleware/uploadMiddleware');
app.use('/avatars', express.static(avatarDirectory));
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

app.get('/api/health', (_request, response) => {
  const connected = mongoose.connection.readyState === 1;
  return response.status(connected ? 200 : 503).json({ status: connected ? 'ok' : 'unavailable' });
});
app.use(notFoundMiddleware);
app.use(errorMiddleware);

async function startServer() {
  try {
    if ((process.env.JWT_SECRET || '').trim().length < 32) {
      throw new Error('JWT_SECRET must contain at least 32 characters.');
    }
    await verifyStorageConnection();
    await connectDatabase(MONGODB_URI);
    await seedUniversities();
    const telebirrIssues = telebirrService.getConfigurationIssues();
    if (telebirrIssues.length) {
      console.warn('Telebirr payments are unavailable:', telebirrIssues.join(' '));
    }
    const httpServer = http.createServer(app);
    attachSocketServer(httpServer);
    httpServer.listen(PORT, '0.0.0.0', () => {
      console.log(`EU-ARCP API listening on port ${PORT}`);
    });
  } catch (error) {
    console.error('Failed to start the server:', error.message);
    process.exit(1);
  }
}

if (require.main === module) {
  startServer();
}

module.exports = app;
