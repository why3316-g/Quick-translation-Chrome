const DEFAULT_PREFERENCES = {
  direction: 'auto',
  lastInput: ''
};

chrome.runtime.onInstalled.addListener(async () => {
  const current = await chrome.storage.local.get('kuaiyi_preferences');
  if (!current.kuaiyi_preferences) {
    await chrome.storage.local.set({ kuaiyi_preferences: DEFAULT_PREFERENCES });
  }
});
