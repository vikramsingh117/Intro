// Preloads lightweight monitor desktop apps in the background when entering the monitor.
let monitorAppsPreloaded;

export function preloadMonitorApps() {
  if (typeof window === 'undefined' || monitorAppsPreloaded) return;
  monitorAppsPreloaded = true;
  void import('./Terminal').catch(() => {});
  void import('./TaskManager').catch(() => {});
  void import('./AssetCredits').catch(() => {});
  void import('../AboutChat').catch(() => {});
  void import('./GitHubSnapshot').catch(() => {});
  void import('./LeetCodeSnapshot').catch(() => {});
  void import('./History').catch(() => {});
  void import('./Rewind').catch(() => {});
}
