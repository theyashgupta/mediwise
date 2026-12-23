export type NativeBridge = {
  platform: "ios" | "android";
  openBrowser(url: string): Promise<void>;
};
