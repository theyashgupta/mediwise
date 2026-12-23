export type NativeBridge = {
  openBrowser(url: string): Promise<void>;
};
