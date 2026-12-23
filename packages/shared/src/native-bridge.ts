export type NativeBridge = {
  platform: "ios" | "android";
  getAppId(): Promise<string>;
  openBrowser(url: string): Promise<void>;
};
