// Purpose: Stores the global public appearance selected by an administrator.
const mongoose = require('mongoose');
const DEFAULT_APPEARANCE = require('../config/siteAppearanceDefaults');

const schema = new mongoose.Schema({
  key: { type: String, default: 'main', unique: true, immutable: true },
  primaryColor: { type: String, default: DEFAULT_APPEARANCE.primaryColor, required: true },
  backgroundColor: { type: String, default: DEFAULT_APPEARANCE.backgroundColor, required: true },
  headerBackgroundColor: { type: String, default: DEFAULT_APPEARANCE.headerBackgroundColor },
  headerTextColor: { type: String, default: DEFAULT_APPEARANCE.headerTextColor },
  footerBackgroundColor: { type: String, default: DEFAULT_APPEARANCE.footerBackgroundColor },
  footerTextColor: { type: String, default: DEFAULT_APPEARANCE.footerTextColor },
  cardBackgroundColor: { type: String, default: DEFAULT_APPEARANCE.cardBackgroundColor },
  textColor: { type: String, default: DEFAULT_APPEARANCE.textColor },
  imageBrightness: {
    type: Number,
    default: DEFAULT_APPEARANCE.imageBrightness,
    min: 50,
    max: 150,
    required: true,
  },
  animationsEnabled: { type: Boolean, default: DEFAULT_APPEARANCE.animationsEnabled, required: true },
  transitionDuration: {
    type: Number,
    default: DEFAULT_APPEARANCE.transitionDuration,
    min: 0,
    max: 1000,
    required: true,
  },
  animationStyle: {
    type: String,
    enum: ['fade', 'slide', 'scale'],
    default: DEFAULT_APPEARANCE.animationStyle,
    required: true,
  },
  animationColor: { type: String, default: DEFAULT_APPEARANCE.animationColor, required: true },
  brandName: { type: String, default: DEFAULT_APPEARANCE.brandName, trim: true, maxlength: 80 },
  pageTitle: {
    type: String,
    default: DEFAULT_APPEARANCE.pageTitle,
    trim: true,
    maxlength: 160,
  },
  pageDescription: {
    type: String,
    default: DEFAULT_APPEARANCE.pageDescription,
    trim: true,
    maxlength: 300,
  },
  headerSubtitle: {
    type: String,
    default: DEFAULT_APPEARANCE.headerSubtitle,
    trim: true,
    maxlength: 120,
  },
  logoUrl: { type: String, default: DEFAULT_APPEARANCE.logoUrl, trim: true, maxlength: 2048 },
  heroEyebrow: { type: String, default: DEFAULT_APPEARANCE.heroEyebrow, trim: true, maxlength: 100 },
  heroTitle: {
    type: String,
    default: DEFAULT_APPEARANCE.heroTitle,
    trim: true,
    maxlength: 300,
  },
  heroDescription: {
    type: String,
    default: DEFAULT_APPEARANCE.heroDescription,
    trim: true,
    maxlength: 1200,
  },
  heroImageUrl: { type: String, default: DEFAULT_APPEARANCE.heroImageUrl, trim: true, maxlength: 2048 },
  heroImageAlt: {
    type: String,
    default: DEFAULT_APPEARANCE.heroImageAlt,
    trim: true,
    maxlength: 160,
  },
  heroCaption: {
    type: String,
    default: DEFAULT_APPEARANCE.heroCaption,
    trim: true,
    maxlength: 250,
  },
  aboutTitle: {
    type: String,
    default: DEFAULT_APPEARANCE.aboutTitle,
    trim: true,
    maxlength: 200,
  },
  aboutContent: {
    type: String,
    default: DEFAULT_APPEARANCE.aboutContent,
    trim: true,
    maxlength: 5000,
  },
  aboutTagline: {
    type: String,
    default: DEFAULT_APPEARANCE.aboutTagline,
    trim: true,
    maxlength: 200,
  },
  aboutTaglineDescription: {
    type: String,
    default: DEFAULT_APPEARANCE.aboutTaglineDescription,
    trim: true,
    maxlength: 300,
  },
  footerText: {
    type: String,
    default: DEFAULT_APPEARANCE.footerText,
    trim: true,
    maxlength: 250,
  },
  maintenanceMode: { type: Boolean, default: false },
  chatEnabled: { type: Boolean, default: true },
  maintenanceMessage: {
    type: String,
    default: 'The platform is temporarily unavailable while scheduled maintenance is in progress. Please try again later.',
    maxlength: 500,
  },
}, { timestamps: true });

module.exports = mongoose.models.SiteAppearance || mongoose.model('SiteAppearance', schema);
