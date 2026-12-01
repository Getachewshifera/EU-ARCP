// Purpose: Provides safe public site appearance settings and admin updates.
const fs = require('fs/promises');
const path = require('path');
const SiteAppearance = require('../models/SiteAppearance');
const DEFAULT_APPEARANCE = require('../config/siteAppearanceDefaults');
const { PUBLIC_API_URL } = require('../config/environment');
const { siteImageDirectory } = require('../middleware/uploadMiddleware');
const { validateAppearance } = require('../validators/siteSettingsValidator');
const { validateMaintenance } = require('../validators/maintenanceValidator');
const { cacheMaintenanceState, DEFAULT_MESSAGE, getMaintenanceState } = require('../services/maintenanceService');

const SITE_IMAGE_TYPES = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

function isValidImageSignature(buffer, extension) {
  if (extension === '.jpg' || extension === '.jpeg') {
    return buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
  }
  if (extension === '.png') {
    return buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  return extension === '.webp'
    && buffer.length >= 12
    && buffer.toString('ascii', 0, 4) === 'RIFF'
    && buffer.toString('ascii', 8, 12) === 'WEBP';
}

function getSiteImageUrl(filename) {
  const origin = new URL(PUBLIC_API_URL).origin;
  return new URL(`/api/site/assets/${encodeURIComponent(filename)}`, origin).toString();
}

function getManagedSiteImageFilename(imageUrl) {
  const origin = new URL(PUBLIC_API_URL).origin;
  const prefix = new URL('/api/site/assets/', origin).toString();
  if (typeof imageUrl !== 'string' || !imageUrl.startsWith(prefix)) return null;
  const filename = imageUrl.slice(prefix.length);
  return /^[a-f\d-]{36}\.(?:jpe?g|png|webp)$/i.test(filename) ? filename : null;
}

async function removeUploadedImage(filePath) {
  if (!filePath) return;
  try {
    await fs.unlink(filePath);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

async function getAppearance(_request, response, next) {
  try {
    const appearance = await SiteAppearance.findOne({ key: 'main' })
      .lean();
    return response.json({ appearance: { ...DEFAULT_APPEARANCE, ...(appearance || {}) } });
  } catch (error) {
    return next(error);
  }
}

async function getSiteImage(request, response, next) {
  const filename = path.basename(request.params.filename || '');
  if (!/^[a-f\d-]{36}\.(?:jpe?g|png|webp)$/i.test(filename)) return response.sendStatus(404);

  try {
    const appearance = await SiteAppearance.findOne({ key: 'main' })
      .select('logoUrl heroImageUrl')
      .lean();
    const imageUrl = getSiteImageUrl(filename);
    if (![appearance?.logoUrl, appearance?.heroImageUrl].includes(imageUrl)) return response.sendStatus(404);

    response.type(SITE_IMAGE_TYPES[path.extname(filename).toLowerCase()]);
    return response.sendFile(path.join(siteImageDirectory, filename), (error) => {
      if (!error) return;
      if (error.code === 'ENOENT') return response.sendStatus(404);
      return next(error);
    });
  } catch (error) {
    return next(error);
  }
}

async function uploadAppearanceImage(request, response, next) {
  if (!request.file) return response.status(400).json({ message: 'Choose a site image to upload.' });
  const field = request.body?.field;
  if (!['logoUrl', 'heroImageUrl'].includes(field)) {
    try {
      await removeUploadedImage(request.file.path);
    } catch (error) {
      return next(error);
    }
    return response.status(400).json({ message: 'Choose whether this image is for the logo or home hero.' });
  }

  try {
    const extension = path.extname(request.file.filename).toLowerCase();
    const image = await fs.readFile(request.file.path);
    if (SITE_IMAGE_TYPES[extension] !== request.file.mimetype || !isValidImageSignature(image, extension)) {
      await removeUploadedImage(request.file.path);
      return response.status(400).json({ message: 'The uploaded file is not a valid JPEG, PNG, or WebP image.' });
    }

    const previousAppearance = await SiteAppearance.findOne({ key: 'main' })
      .select('logoUrl heroImageUrl')
      .lean();
    const previousImageUrl = previousAppearance?.[field];
    const appearance = await SiteAppearance.findOneAndUpdate(
      { key: 'main' },
      {
        $set: { [field]: getSiteImageUrl(request.file.filename) },
        $setOnInsert: { key: 'main' },
      },
      { returnDocument: 'after', upsert: true, runValidators: true, setDefaultsOnInsert: true },
    ).lean();
    if (previousImageUrl && previousImageUrl !== appearance[field]
      && ![appearance.logoUrl, appearance.heroImageUrl].includes(previousImageUrl)) {
      const previousFilename = getManagedSiteImageFilename(previousImageUrl);
      if (previousFilename) {
        try {
          await removeUploadedImage(path.join(siteImageDirectory, previousFilename));
        } catch (cleanupError) {
          console.error('Unable to remove a replaced site image:', cleanupError.message);
        }
      }
    }
    return response.status(201).json({ appearance: { ...DEFAULT_APPEARANCE, ...appearance } });
  } catch (error) {
    try {
      await removeUploadedImage(request.file.path);
    } catch (cleanupError) {
      console.error('Unable to remove a failed site image upload:', cleanupError.message);
    }
    return next(error);
  }
}

async function getChatStatus(_request, response, next) {
  try {
    const settings = await SiteAppearance.findOne({ key: 'main' }).select('chatEnabled').lean();
    return response.json({ enabled: settings?.chatEnabled !== false });
  } catch (error) {
    return next(error);
  }
}

async function updateChatStatus(request, response, next) {
  if (typeof request.body?.enabled !== 'boolean') {
    return response.status(400).json({ message: 'Chat enabled state must be a boolean.' });
  }
  try {
    const settings = await SiteAppearance.findOneAndUpdate(
      { key: 'main' },
      {
        $set: { chatEnabled: request.body.enabled },
        $setOnInsert: { key: 'main', ...DEFAULT_APPEARANCE },
      },
      { returnDocument: 'after', upsert: true, runValidators: true, setDefaultsOnInsert: true },
    ).select('chatEnabled').lean();
    return response.json({ enabled: settings.chatEnabled !== false });
  } catch (error) {
    return next(error);
  }
}

async function updateAppearance(request, response, next) {
  const result = validateAppearance(request.body)
  if (result.error) return response.status(400).json({ message: result.error });

  try {
    const appearance = await SiteAppearance.findOneAndUpdate(
      { key: 'main' },
      { $set: result.value, $setOnInsert: { key: 'main' } },
      { returnDocument: 'after', upsert: true, runValidators: true, setDefaultsOnInsert: true },
    ).lean();
    return response.json({ appearance: { ...DEFAULT_APPEARANCE, ...appearance } });
  } catch (error) {
    return next(error);
  }
}

async function getMaintenance(_request, response, next) {
  try {
    const maintenance = await getMaintenanceState();
    return response.json({ maintenance });
  } catch (error) {
    return next(error);
  }
}

async function updateMaintenance(request, response, next) {
  const result = validateMaintenance(request.body);
  if (result.error) return response.status(400).json({ message: result.error });

  try {
    const settings = await SiteAppearance.findOneAndUpdate(
      { key: 'main' },
      {
        $set: {
          maintenanceMode: result.value.enabled,
          maintenanceMessage: result.value.message,
        },
        $setOnInsert: {
          key: 'main',
          primaryColor: '#2563eb',
          backgroundColor: '#f4f7fb',
        },
      },
      { returnDocument: 'after', upsert: true, runValidators: true, setDefaultsOnInsert: true },
    ).select('maintenanceMode maintenanceMessage').lean();
    const maintenance = {
      enabled: settings.maintenanceMode === true,
      message: settings.maintenanceMessage || DEFAULT_MESSAGE,
    };
    cacheMaintenanceState(maintenance);
    return response.json({ maintenance });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  getAppearance,
  getSiteImage,
  uploadAppearanceImage,
  updateAppearance,
  getChatStatus,
  updateChatStatus,
  getMaintenance,
  updateMaintenance,
};
