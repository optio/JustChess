/**
 * Vercel Web Analytics initialization.
 * 
 * Tracks page views and user interactions automatically when deployed on Vercel.
 * In development mode, analytics are disabled by default.
 */
import { inject } from './vendor/vercel-analytics.js';

// Initialize Vercel Web Analytics
inject();
