/** Stand-in for virtual:pwa-register/react in the single-file preview build. */
export function useRegisterSW(_options?: unknown) {
  const none: [boolean, (v: boolean) => void] = [false, () => undefined];
  return { needRefresh: none, offlineReady: none, updateServiceWorker: async (_reload?: boolean) => undefined };
}
