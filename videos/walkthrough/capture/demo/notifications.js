// @ts-nocheck
// Capture-only stand-in for src/notifications.js: no push prompts on camera.
export const MIN_BHAJANS_BEFORE_ASKING = 3;
export const pushSupported = async () => false;
export const shouldOfferNotifications = () => false;
export const saveNotificationToken = async () => {};
export const detachNotificationToken = async () => {};
export const enableNotifications = async () => false;
export const dismissNotificationPrompt = () => {};
export const refreshNotificationToken = async () => {};
